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

// Define cómo vamos a representar una butaca dentro de la interfaz.
export interface ButacaUI {
  id?: string;             // UUID en Supabase
  codigo: string;          // Ej: "H-12"
  fila: string;            // "A".."T"
  columna: number;         // 1..28
  tipo: 'ESTANDAR' | 'ACCESIBLE' | 'VIP';
  precioAdicional: number;
  ocupada: boolean;
}

// Esto representa una fila completa de la sala.
export interface FilaSalaUI {
  letra: string;
  tipoFila: 'ESTANDAR' | 'ACCESIBLE' | 'VIP';
  bloqueIzq: ButacaUI[];
  bloqueCentro: ButacaUI[];
  bloqueDer: ButacaUI[];
}

@Component({
  imports: [RouterLink, DatePipe],
  selector: 'app-sala-butacas',
  styleUrl: './sala-butacas.css',
  templateUrl: './sala-butacas.html',
})
export class SalaButacas implements OnDestroy {
  // Input automático de la ruta '/butacas/:funcionId'
  funcionId = input.required<string>();

  private readonly router = inject(Router);
  private readonly funcionService = inject(FuncionService);
  private readonly peliculaStore = inject(PeliculaStore);
  private readonly compraStore = inject(CompraStore);
  private readonly supabaseService = inject(SupabaseService);

  private canalRealtime: RealtimeChannel | null = null;
  private mapaButacasDb = new Map<string, string>(); // 'Fila-Col' => id UUID

  // Guarda la función actual.
  readonly funcion = signal<Funcion | null>(null);

  // Guarda la película correspondiente.
  readonly pelicula = signal<Pelicula | null>(null);

  // Indica si todavía estamos cargando información.
  readonly cargando = signal<boolean>(true);

  // Mapa de filas y butacas
  readonly filas = signal<FilaSalaUI[]>([]);

  // Butacas elegidas por el usuario
  readonly seleccionadas = signal<ButacaUI[]>([]);

  // Mensaje de error si se rompe la regla de asiento huérfano
  readonly errorHuerfano = signal<string | null>(null);

  // Cálculo del total acumulado con computed()
  readonly precioTotal = computed(() => {
    const f = this.funcion();
    const p = this.pelicula();
    const base = (p?.en_preventa && p?.precio_preventa != null && Number(p.precio_preventa) > 0)
      ? Number(p.precio_preventa)
      : (f ? Number(f.precio_base) : 0);
    return this.seleccionadas().reduce((acum, b) => acum + base + b.precioAdicional, 0);
  });

  // Alerta si seleccionó alguna butaca VIP (RN-03)
  readonly tieneVipSeleccionada = computed(() => {
    return this.seleccionadas().some(b => b.tipo === 'VIP');
  });

  constructor() {
    effect(async () => {
      const id = this.funcionId();
      if (!id) return;
      this.cargando.set(true);

      // 1. Cargar función y película
      const f = await this.funcionService.obtenerPorId(id);
      this.funcion.set(f);
      if (f) {
        const p = this.peliculaStore.find(f.pelicula_id);
        this.pelicula.set(p || null);
        // 2. Cargar catálogo de butacas específicas de esta sala
        await this.cargarMapaButacas(f.sala_id);
      }

      // 3. Consultar butacas ocupadas en Supabase para esta función (RF-14)
      const ocupadasIds = await this.obtenerButacasOcupadas(id);

      // 4. Generar la sala con su estado real de ocupación
      this.generarEstructuraSala(ocupadasIds);
      this.cargando.set(false);

      // 5. Suscripción en tiempo real vía WebSocket (RF-15, RNF-07)
      this.iniciarRealtime(id);
    });
  }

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

  // Genera las 20 filas (A a la T) según las Reglas de Negocio
  private generarEstructuraSala(ocupadasIds: Set<string>): void {
    const letrasFilas = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T'];
    const resultado: FilaSalaUI[] = [];
    
    for (const letra of letrasFilas) {
      const esAccesible = letra === 'J' || letra === 'K';
      const esVip = letra === 'R' || letra === 'S' || letra === 'T';
      const tipo: 'ESTANDAR' | 'ACCESIBLE' | 'VIP' = esAccesible ? 'ACCESIBLE' : (esVip ? 'VIP' : 'ESTANDAR');
      const adicional = esVip ? 1500 : 0;
      
      if (esAccesible) {
        resultado.push({
          letra,
          tipoFila: tipo,
          bloqueIzq: this.crearBloque(letra, 1, 2, tipo, adicional, ocupadasIds),
          bloqueCentro: this.crearBloque(letra, 3, 12, tipo, adicional, ocupadasIds),
          bloqueDer: this.crearBloque(letra, 13, 14, tipo, adicional, ocupadasIds),
        });
      } else {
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

    // Deseleccionar si otra compra concurrente ocupó alguna seleccionada
    this.seleccionadas.update(sel => sel.filter(b => !b.id || !ocupadasIds.has(b.id)));
  }

  ngOnDestroy(): void {
    if (this.canalRealtime) {
      this.canalRealtime.unsubscribe();
      this.canalRealtime = null;
    }
  }

  // Toggle de selección al tocar una butaca
  seleccionarButaca(butaca: ButacaUI): void {
    //Si ya está ocupada:No hacemos nada.
    if (butaca.ocupada) return;
    const actual = this.seleccionadas();
    const yaElegida = actual.some(b => b.codigo === butaca.codigo);
    let nuevaSeleccion: ButacaUI[];
    //¿Esta butaca ya estaba seleccionada?
    if (yaElegida) {
      //si no esta seleccionada la agregamos
      nuevaSeleccion = actual.filter(b => b.codigo !== butaca.codigo);
    } else {
      nuevaSeleccion = [...actual, butaca];
    }
    //actualizamos la signal.
    this.seleccionadas.set(nuevaSeleccion);
    //verificamos que la selección sea válida.
    this.validarReglaAsientoHuerfano(nuevaSeleccion);
  }
  //"¿Esta butaca está seleccionada?"
  //Esto seguramente lo usamos en el HTML para cambiar visualmente una butaca seleccionada
  estaSeleccionada(codigo: string): boolean {
    return this.seleccionadas().some(b => b.codigo === codigo);
  }

  // RN-04: Validador de Butacas Contiguas y Asiento Huérfano
  private validarReglaAsientoHuerfano(seleccion: ButacaUI[]): void {
    //limpia cualquier error anterior.
    this.errorHuerfano.set(null);
    //Si no hay selección, no hay nada que validar.
    if (seleccion.length === 0) return;
    // Agrupamos la selección por fila
    //Después obtiene las filas afectadas:
    const filasAfectadas = new Set(seleccion.map(b => b.fila));
    for (const fLetra of filasAfectadas) {
      const filaObj = this.filas().find(f => f.letra === fLetra);
      if (!filaObj) continue;
      // Evaluamos cada bloque (izq, centro, der) por separado ya que están separados por pasillos
      for (const bloque of [filaObj.bloqueIzq, filaObj.bloqueCentro, filaObj.bloqueDer]) {
        if (bloque.length < 3) continue;
        // Representación de ocupación (0 = libre, 1 = ocupado/seleccionado)
        const estado = bloque.map(b => (b.ocupada || seleccion.some(s => s.codigo === b.codigo)) ? 1 : 0);
        for (let i = 0; i < estado.length; i++) {
          // Si encontramos un asiento libre aislado (de ancho 1)
          if (estado[i] === 0) {
            const librePorIzquierda = (i === 0) || (estado[i - 1] === 1);
            const librePorDerecha = (i === estado.length - 1) || (estado[i + 1] === 1);
            if (librePorIzquierda && librePorDerecha) {
              const tieneSeleccionEnEsteBloque = bloque.some(b => seleccion.some(s => s.codigo === b.codigo));
              if (tieneSeleccionEnEsteBloque) {
                this.errorHuerfano.set(`No podés dejar un único asiento libre solitario en la Fila ${fLetra}. Por favor elegí asientos contiguos.`);
                return;
              }
            }
          }
        }
      }
    }
  }

  // Continuar hacia el Candy Bar
  continuarAlCandy(): void {
    if (this.seleccionadas().length === 0 || this.errorHuerfano() || !this.funcion() || !this.pelicula()) return;
    // Guardamos la función, la película y las butacas en el Carrito
    this.compraStore.iniciarCompra(this.funcion()!, this.pelicula()!, this.seleccionadas());
    // Navegamos al Candy Bar
    this.router.navigate(['/candy']);
  }
}


/*
SalaButacas
│
├── funcionId
│     └── recibe el ID desde la URL
│
├── FuncionService
│     └── busca la función
│
├── PeliculaStore
│     └── busca la película
│
├── filas
│     └── contiene las 20 filas y sus butacas
│
├── seleccionadas
│     └── contiene las butacas elegidas
│
├── precioTotal
│     └── calcula cuánto debe pagar
│
├── tieneVipSeleccionada
│     └── detecta si eligió VIP
│
├── generarEstructuraSala()
│     └── crea filas y butacas
│
├── seleccionarButaca()
│     └── agrega/quita butacas
│
├── validarReglaAsientoHuerfano()
│     └── controla la regla de contigüidad
│
└── continuarAlCandy()
      └── valida y continúa al siguiente paso
*/