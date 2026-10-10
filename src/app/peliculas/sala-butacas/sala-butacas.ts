import { Component, computed, effect, inject, input, signal, OnDestroy } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { FuncionService } from '../../core/services/funcion';
import { PeliculaStore } from '../../pelicula.store';
import { Funcion } from '../../core/models/funcion.model';
import { Pelicula } from '../../core/models/pelicula.model';
import { CompraStore } from '../../core/services/compra.store';
import { SupabaseService } from '../../core/services/supabase';
import { RealtimeChannel } from '@supabase/supabase-js';

// Representacion de una butaca en la interfaz grafica del mapa
export interface ButacaUI {
  id?: string;
  codigo: string;
  fila: string;
  columna: number;
  tipo: 'ESTANDAR' | 'ACCESIBLE' | 'VIP';
  precioAdicional: number;
  ocupada: boolean;
}

// Representacion de una fila completa de la sala dividida en 3 bloques
export interface FilaSalaUI {
  letra: string;
  tipoFila: 'ESTANDAR' | 'ACCESIBLE' | 'VIP';
  bloqueIzq: ButacaUI[];
  bloqueCentro: ButacaUI[];
  bloqueDer: ButacaUI[];
}

// Componente interactivo del mapa de sala y seleccion de butacas.
// Implementa:
// - RN-01: 20 filas (A a T) con division en 3 bloques (4 izq, 20 centro, 4 der).
// - RN-02: Filas J y K adaptadas para personas con discapacidad (14 asientos por fila).
// - RN-03: Ultimas 3 filas (R, S, T) con categoria VIP, tarifa diferencial y confirmacion.
// - RN-04: Algoritmo validador de butacas contiguas y bloqueo de asiento huerfano.
// - Supabase Realtime: Sincronizacion en vivo por WebSockets de asientos ocupados.
@Component({
  imports: [RouterLink, DatePipe],
  selector: 'app-sala-butacas',
  styleUrl: './sala-butacas.css',
  templateUrl: './sala-butacas.html',
})
export class SalaButacas implements OnDestroy {
  // Parametro de ruta con el ID de la funcion
  funcionId = input.required<string>();

  private readonly router = inject(Router);
  private readonly funcionService = inject(FuncionService);
  private readonly peliculaStore = inject(PeliculaStore);
  private readonly compraStore = inject(CompraStore);
  private readonly supabaseService = inject(SupabaseService);

  private canalRealtime: RealtimeChannel | null = null;
  private mapaButacasDb = new Map<string, string>(); // 'Fila-Col' => id UUID

  // Signal con la funcion actual cargada
  readonly funcion = signal<Funcion | null>(null);

  // Signal con la pelicula proyectada
  readonly pelicula = signal<Pelicula | null>(null);

  // Estado de carga inicial
  readonly cargando = signal<boolean>(true);

  // Estructura completa de filas y butacas de la sala
  readonly filas = signal<FilaSalaUI[]>([]);

  // Array de butacas seleccionadas actualmente por el usuario
  readonly seleccionadas = signal<ButacaUI[]>([]);

  // Mensaje de advertencia si la seleccion infringe la regla de asiento huerfano (RN-04)
  readonly errorHuerfano = signal<string | null>(null);

  // Calculo reactivo del total monetario segun tarifa base y recargos VIP (RN-03, RN-11)
  readonly precioTotal = computed(() => {
    const f = this.funcion();
    const p = this.pelicula();
    const base = (p?.en_preventa && p?.precio_preventa != null && Number(p.precio_preventa) > 0)
      ? Number(p.precio_preventa)
      : (f ? Number(f.precio_base) : 0);
    return this.seleccionadas().reduce((acum, b) => acum + base + b.precioAdicional, 0);
  });

  // Alerta si el usuario selecciono al menos una butaca VIP (RN-03)
  readonly tieneVipSeleccionada = computed(() => {
    return this.seleccionadas().some(b => b.tipo === 'VIP');
  });

  constructor() {
    effect(async () => {
      const id = this.funcionId();
      if (!id) return;
      this.cargando.set(true);

      // 1. Cargar funcion y pelicula
      const f = await this.funcionService.obtenerPorId(id);
      this.funcion.set(f);
      if (f) {
        const p = this.peliculaStore.find(f.pelicula_id);
        this.pelicula.set(p || null);
        // 2. Mapear UUIDs de butacas en base de datos para esta sala fisica
        await this.cargarMapaButacas(f.sala_id);
      }

      // 3. Consultar asientos actualmente reservados u ocupados en Supabase
      const ocupadasIds = await this.obtenerButacasOcupadas(id);

      // 4. Generar la distribucion fisica de la sala (RN-01, RN-02, RN-03)
      this.generarEstructuraSala(ocupadasIds);
      this.cargando.set(false);

      // 5. Suscribir al canal WebSockets para reflejar ocupaciones en vivo
      this.iniciarRealtime(id);
    });
  }

  // Consulta los UUIDs de las butacas de la sala para mapear coordenadas fila-columna
  private async cargarMapaButacas(salaId: string): Promise<void> {
    this.mapaButacasDb.clear();
    const { data } = await this.supabaseService
      .from('butacas')
      .select('id, fila, columna')
      .eq('sala_id', salaId);
    if (data) {
      data.forEach(b => {
        this.mapaButacasDb.set(`${b.fila}-${b.columna}`, b.id);
      });
    }
  }

  // Obtiene los IDs de butacas reservadas en ordenes vigentes
  private async obtenerButacasOcupadas(funcionId: string): Promise<Set<string>> {
    const { data } = await this.supabaseService
      .from('items_entrada')
      .select('butaca_id, ordenes_compra!inner(estado)')
      .eq('funcion_id', funcionId)
      .neq('ordenes_compra.estado', 'CANCELADA');

    const idsOcupadas = new Set<string>();
    if (data) {
      data.forEach(item => {
        if (item.butaca_id) idsOcupadas.add(item.butaca_id);
      });
    }
    return idsOcupadas;
  }

  // Genera las 20 filas (A a T) aplicando sectores accesibles y VIP (RN-01, RN-02, RN-03)
  private generarEstructuraSala(ocupadasIds: Set<string>): void {
    const letrasFilas = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T'];
    const resultado: FilaSalaUI[] = [];
    
    for (const letra of letrasFilas) {
      const esAccesible = letra === 'J' || letra === 'K';
      const esVip = letra === 'R' || letra === 'S' || letra === 'T';
      const tipo: 'ESTANDAR' | 'ACCESIBLE' | 'VIP' = esAccesible ? 'ACCESIBLE' : (esVip ? 'VIP' : 'ESTANDAR');
      const adicional = esVip ? 1500 : 0;
      
      // Filas J y K son adaptadas para movilidad reducida con capacidad de 14 butacas (RN-02)
      if (esAccesible) {
        resultado.push({
          letra,
          tipoFila: tipo,
          bloqueIzq: this.crearBloque(letra, 1, 2, tipo, adicional, ocupadasIds),
          bloqueCentro: this.crearBloque(letra, 3, 12, tipo, adicional, ocupadasIds),
          bloqueDer: this.crearBloque(letra, 13, 14, tipo, adicional, ocupadasIds),
        });
      } else {
        // Filas estandar y VIP con 28 butacas (4 izq, 20 centro, 4 der) segun RN-01 y RN-03
        resultado.push({
          letra,
          tipoFila: tipo,
          bloqueIzq: this.crearBloque(letra, 1, 4, tipo, adicional, ocupadasIds),
          bloqueCentro: this.crearBloque(letra, 5, 24, tipo, adicional, ocupadasIds),
          bloqueDer: this.crearBloque(letra, 25, 28, tipo, adicional, ocupadasIds),
        });
      }
    }
    this.filas.set(resultado);
  }

  // Crea el array de butacas para un bloque especifico
  private crearBloque(
    fila: string,
    colInicio: number,
    colFin: number,
    tipo: 'ESTANDAR' | 'ACCESIBLE' | 'VIP',
    precioAdicional: number,
    ocupadasIds: Set<string>
  ): ButacaUI[] {
    const bloque: ButacaUI[] = [];
    for (let c = colInicio; c <= colFin; c++) {
      const codigo = `${fila}-${c}`;
      const butacaId = this.mapaButacasDb.get(codigo);
      const estaOcupada = butacaId ? ocupadasIds.has(butacaId) : false;

      bloque.push({
        id: butacaId,
        codigo,
        fila,
        columna: c,
        tipo,
        precioAdicional,
        ocupada: estaOcupada,
      });
    }
    return bloque;
  }

  // Suscribe al canal Realtime para recibir bloqueos de butacas en tiempo real
  private iniciarRealtime(funcionId: string): void {
    if (this.canalRealtime) {
      this.canalRealtime.unsubscribe();
      this.canalRealtime = null;
    }

    try {
      this.canalRealtime = this.supabaseService.cliente
        .channel(`sala-butacas-${funcionId}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'items_entrada' },
          async () => {
            await this.refrescarOcupacion(funcionId);
          }
        )
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'ordenes_compra' },
          async () => {
            await this.refrescarOcupacion(funcionId);
          }
        )
        .subscribe();
    } catch (e) {
      console.warn('Realtime operando en modo directo:', e);
    }
  }

  // Sincroniza la ocupacion en la vista cuando otro cliente realiza una compra
  private async refrescarOcupacion(funcionId: string): Promise<void> {
    const ocupadasIds = await this.obtenerButacasOcupadas(funcionId);
    this.filas.update(filasActuales => {
      return filasActuales.map(fila => ({
        ...fila,
        bloqueIzq: fila.bloqueIzq.map(b => ({ ...b, ocupada: b.id ? ocupadasIds.has(b.id) : false })),
        bloqueCentro: fila.bloqueCentro.map(b => ({ ...b, ocupada: b.id ? ocupadasIds.has(b.id) : false })),
        bloqueDer: fila.bloqueDer.map(b => ({ ...b, ocupada: b.id ? ocupadasIds.has(b.id) : false }))
      }));
    });

    // Deseleccionar si otra compra concurrente ocupo alguna butaca que tenia marcada
    this.seleccionadas.update(sel => sel.filter(b => !b.id || !ocupadasIds.has(b.id)));
  }

  ngOnDestroy(): void {
    if (this.canalRealtime) {
      this.canalRealtime.unsubscribe();
      this.canalRealtime = null;
    }
  }

  // Alterna la seleccion de una butaca y ejecuta el validador de butacas contiguas
  seleccionarButaca(butaca: ButacaUI): void {
    if (butaca.ocupada) return;
    const actual = this.seleccionadas();
    const yaElegida = actual.some(b => b.codigo === butaca.codigo);
    let nuevaSeleccion: ButacaUI[];

    if (yaElegida) {
      nuevaSeleccion = actual.filter(b => b.codigo !== butaca.codigo);
    } else {
      nuevaSeleccion = [...actual, butaca];
    }
    this.seleccionadas.set(nuevaSeleccion);
    this.validarReglaAsientoHuerfano(nuevaSeleccion);
  }

  // Comprueba si una butaca se encuentra marcada en la seleccion activa
  estaSeleccionada(codigo: string): boolean {
    return this.seleccionadas().some(b => b.codigo === codigo);
  }

  // Validador de butacas contiguas y asiento huerfano (RN-04)
  // Impide que una seleccion deje un unico asiento libre aislado entre ocupados o contra el extremo
  private validarReglaAsientoHuerfano(seleccion: ButacaUI[]): void {
    this.errorHuerfano.set(null);
    if (seleccion.length === 0) return;

    const filasAfectadas = new Set(seleccion.map(b => b.fila));
    for (const fLetra of filasAfectadas) {
      const filaObj = this.filas().find(f => f.letra === fLetra);
      if (!filaObj) continue;

      // Evaluamos cada bloque (izq, centro, der) por separado ya que estan divididos por pasillos
      for (const bloque of [filaObj.bloqueIzq, filaObj.bloqueCentro, filaObj.bloqueDer]) {
        if (bloque.length < 3) continue;

        // Vector de ocupacion: 1 = ocupado o seleccionado, 0 = libre
        const estado = bloque.map(b => (b.ocupada || seleccion.some(s => s.codigo === b.codigo)) ? 1 : 0);
        for (let i = 0; i < estado.length; i++) {
          if (estado[i] === 0) {
            const librePorIzquierda = (i === 0) || (estado[i - 1] === 1);
            const librePorDerecha = (i === estado.length - 1) || (estado[i + 1] === 1);
            if (librePorIzquierda && librePorDerecha) {
              const tieneSeleccionEnEsteBloque = bloque.some(b => seleccion.some(s => s.codigo === b.codigo));
              if (tieneSeleccionEnEsteBloque) {
                this.errorHuerfano.set(`No podes dejar un unico asiento libre solitario en la Fila ${fLetra}. Por favor elegi asientos contiguos.`);
                return;
              }
            }
          }
        }
      }
    }
  }

  // Almacena la seleccion en el CompraStore y avanza hacia la confiteria
  continuarAlCandy(): void {
    if (this.seleccionadas().length === 0 || this.errorHuerfano() || !this.funcion() || !this.pelicula()) return;
    this.compraStore.iniciarCompra(this.funcion()!, this.pelicula()!, this.seleccionadas());
    this.router.navigate(['/candy']);
  }
}