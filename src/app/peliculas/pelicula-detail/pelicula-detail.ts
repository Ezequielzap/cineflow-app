import { Component, computed, effect, inject, input, signal, OnInit, OnDestroy } from '@angular/core';
import { RouterLink, Router } from '@angular/router';
import { PeliculaStore } from '../../pelicula.store';
import { FuncionService } from '../../core/services/funcion';
import { Funcion } from '../../core/models/funcion.model';
import { ResenaService, Resena } from '../../core/services/resena';
import { AuthService } from '../../core/services/auth';
import { DatePipe, DecimalPipe, UpperCasePipe } from '@angular/common';

// Opcion de dia para la barra horizontal de seleccion de fecha
export interface DiaOpcion {
  fechaKey: string;
  diaNombre: string;
  fechaCorta: string;
  esHoy: boolean;
}

// Agrupacion de funciones bajo una misma experiencia tecnica (formato e idioma)
export interface GrupoExperiencia {
  clave: string;
  formato: string;
  idioma: string;
  precioBase: number;
  funciones: Funcion[];
}

// Componente de detalle de pelicula.
// Permite consultar sinopsis, ficha tecnica, seleccionar funciones por dia y experiencia,
// y publicar opiniones y calificaciones bajo la regla de Comprador Verificado.
@Component({
  selector: 'app-pelicula-detail',
  imports: [RouterLink, DatePipe, DecimalPipe, UpperCasePipe],
  templateUrl: './pelicula-detail.html',
  styleUrl: './pelicula-detail.css',
})
export class PeliculaDetail implements OnInit, OnDestroy {

  // ID de la pelicula proveniente del parametro de ruta
  peliculaId = input.required<string>();

  private readonly store = inject(PeliculaStore);
  private readonly funcionService = inject(FuncionService);
  private readonly resenaService = inject(ResenaService);
  readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  // Pelicula activa recuperada del Store en memoria
  pelicula = computed(() => this.store.find(this.peliculaId()));

  // Atajos directos a las Signals de funciones
  funciones = this.funcionService.funciones;
  cargandoFunciones = this.funcionService.cargando;

  // Signal para la fecha seleccionada (por defecto hoy)
  readonly diaSeleccionado = signal<string>(this.formatearFechaKey(new Date()));

  // Funcion cinematografica elegida para avanzar a sala
  funcionSeleccionada = signal<Funcion | null>(null);

  // Estados reactivos de resenas y calificaciones
  readonly resenas = signal<Resena[]>([]);
  readonly cargandoResenas = signal<boolean>(true);
  readonly esComprador = signal<boolean>(false);
  readonly miResena = signal<Resena | null>(null);

  // Formulario interactivo de resenas
  readonly estrellasSeleccionadas = signal<number>(5);
  readonly estrellasHover = signal<number>(0);
  readonly comentarioInput = signal<string>('');
  readonly enviandoResena = signal<boolean>(false);
  readonly mensajeResenaExito = signal<string | null>(null);
  readonly mensajeResenaError = signal<string | null>(null);
  readonly editandoResena = signal<boolean>(false);

  // Promedio ponderado de estrellas (1 decimal)
  readonly promedioCalificacion = computed<string | null>(() => {
    const list = this.resenas();
    if (!list || list.length === 0) return null;
    const suma = list.reduce((acum, r) => acum + r.estrellas, 0);
    return (suma / list.length).toFixed(1);
  });

  // Total de opiniones registradas
  readonly totalCalificaciones = computed<number>(() => this.resenas().length);

  // Genera dinamicamente los proximos 7 dias para la barra de seleccion
  // Si la pelicula esta en preventa con fecha futura, arranca a partir del dia del estreno
  readonly diasDisponibles = computed<DiaOpcion[]>(() => {
    const p = this.pelicula();
    const lista: DiaOpcion[] = [];
    const diasSemanaNombres = ['DOM', 'LUN', 'MAR', 'MIE', 'JUE', 'VIE', 'SAB'];
    const mesesNombres = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
    
    let base = new Date();
    let esPreventaFutura = false;

    // Si es preventa y tiene fecha_estreno futura, las fechas arrancan en el dia del estreno
    if (p?.en_preventa && p.fecha_estreno) {
      const [y, m, d] = p.fecha_estreno.split('-').map(Number);
      if (y && m && d) {
        const fechaEstreno = new Date(y, m - 1, d);
        const hoy = new Date();
        hoy.setHours(0, 0, 0, 0);
        if (fechaEstreno > hoy) {
          base = fechaEstreno;
          esPreventaFutura = true;
        }
      }
    }

    for (let i = 0; i < 7; i++) {
      const d = new Date(base);
      d.setDate(base.getDate() + i);

      const fechaKey = this.formatearFechaKey(d);
      const diaSemana = diasSemanaNombres[d.getDay()];
      const diaNum = d.getDate();
      const mesStr = mesesNombres[d.getMonth()];

      lista.push({
        fechaKey,
        diaNombre: i === 0 ? (esPreventaFutura ? 'ESTRENO' : 'HOY') : diaSemana,
        fechaCorta: `${diaNum}/${mesStr}`,
        esHoy: i === 0 && !esPreventaFutura
      });
    }
    return lista;
  });

  // Agrupa las funciones del dia seleccionado por formato e idioma (2D, 3D, 4D, etc.)
  readonly gruposExperiencia = computed<GrupoExperiencia[]>(() => {
    const fechaFiltro = this.diaSeleccionado();
    const lista = this.funciones();
    if (!lista || lista.length === 0) return [];

    const delDia = lista.filter(f => {
      const fechaLocal = this.formatearFechaKey(new Date(f.fecha_hora_inicio));
      return fechaLocal === fechaFiltro;
    });

    const mapa = new Map<string, GrupoExperiencia>();

    for (const f of delDia) {
      const clave = `${f.formato}__${f.idioma}`;

      if (!mapa.has(clave)) {
        const peli = this.pelicula();
        const precioEfectivo = (peli?.en_preventa && peli?.precio_preventa != null && Number(peli.precio_preventa) > 0)
          ? Number(peli.precio_preventa)
          : Number(f.precio_base);

        mapa.set(clave, {
          clave,
          formato: f.formato,
          idioma: f.idioma,
          precioBase: precioEfectivo,
          funciones: []
        });
      }

      mapa.get(clave)!.funciones.push(f);
    }

    const formatoPrioridad: Record<string, number> = { '2D': 1, '3D': 2, '4D': 3, '5D': 4 };
    const grupos = Array.from(mapa.values()).sort((a, b) => {
      const pA = formatoPrioridad[a.formato] || 99;
      const pB = formatoPrioridad[b.formato] || 99;
      return pA - pB;
    });

    for (const g of grupos) {
      g.funciones.sort((a, b) => new Date(a.fecha_hora_inicio).getTime() - new Date(b.fecha_hora_inicio).getTime());
    }

    return grupos;
  });

  private focusHandler = () => {
    const id = this.peliculaId();
    if (id) {
      this.funcionService.cargarPorPelicula(id);
      this.cargarResenas(id);
    }
  };

  ngOnInit(): void {
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', this.focusHandler);
    }
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', this.focusHandler);
    }
  }

  constructor() {
    // Escucha cambios en el ID de la pelicula para recargar funciones y resenas
    effect(async () => {
      const id = this.peliculaId();
      if (id) {
        this.funcionService.cargarPorPelicula(id);
        await this.cargarResenas(id);
        await this.verificarPermisoResena();
      }
    });

    // Sincroniza el dia seleccionado con el primer dia disponible en la lista
    effect(() => {
      const dias = this.diasDisponibles();
      if (dias.length > 0) {
        const actual = this.diaSeleccionado();
        if (!actual || !dias.some(d => d.fechaKey === actual)) {
          this.diaSeleccionado.set(dias[0].fechaKey);
        }
      }
    });
  }

  // Carga las resenas de la pelicula y detecta si el usuario ya opino
  async cargarResenas(peliculaId: string): Promise<void> {
    this.cargandoResenas.set(true);
    const lista = await this.resenaService.obtenerPorPelicula(peliculaId);
    this.resenas.set(lista);

    const user = this.authService.usuario();
    if (user) {
      const existente = lista.find(r => r.usuario_id === user.id) || null;
      this.miResena.set(existente);
      if (existente) {
        this.estrellasSeleccionadas.set(existente.estrellas);
        this.comentarioInput.set(existente.comentario);
      }
    } else {
      this.miResena.set(null);
    }
    this.cargandoResenas.set(false);
  }

  // Valida si el usuario compro entradas para habilitar el formulario de resena
  async verificarPermisoResena(): Promise<void> {
    const user = this.authService.usuario();
    const peli = this.pelicula();
    if (!user || !peli) {
      this.esComprador.set(false);
      return;
    }
    const puede = await this.resenaService.verificarUsuarioComprador(peli.id, peli.titulo, user.id);
    this.esComprador.set(puede);
  }

  // Cambia el dia seleccionado en la barra de fechas
  seleccionarDia(fechaKey: string): void {
    this.diaSeleccionado.set(fechaKey);
    const actual = this.funcionSeleccionada();
    if (actual && this.formatearFechaKey(new Date(actual.fecha_hora_inicio)) !== fechaKey) {
      this.funcionSeleccionada.set(null);
    }
  }

  // Marca una funcion especifica
  onSeleccionarFuncion(funcion: Funcion): void {
    this.funcionSeleccionada.set(funcion);
  }

  // Navega al mapa interactivo de butacas de la funcion
  irASeleccionButacas(): void {
    const seleccion = this.funcionSeleccionada();
    if (!seleccion) return;
    this.router.navigate(['/butacas', seleccion.id]);
  }

  // Gestion del hover en las estrellas de calificacion
  setHover(val: number): void {
    this.estrellasHover.set(val);
  }

  // Fija el puntaje en estrellas
  setCalificacion(val: number): void {
    this.estrellasSeleccionadas.set(val);
  }

  // Envia una nueva resena o actualiza la existente
  async enviarResena(): Promise<void> {
    const user = this.authService.usuario();
    const peliId = this.peliculaId();
    if (!user || !peliId) return;

    const comentario = this.comentarioInput().trim();
    if (!comentario) {
      this.mensajeResenaError.set('Por favor escribi una opinion o comentario sobre la pelicula.');
      return;
    }

    this.enviandoResena.set(true);
    this.mensajeResenaExito.set(null);
    this.mensajeResenaError.set(null);

    const existenteId = this.miResena()?.id;
    const { error } = await this.resenaService.guardarResena(
      peliId,
      user.id,
      this.estrellasSeleccionadas(),
      comentario,
      existenteId
    );

    if (error) {
      this.mensajeResenaError.set('Ocurrio un error al guardar tu resena.');
    } else {
      this.mensajeResenaExito.set(existenteId ? 'Tu opinion fue actualizada con exito.' : 'Gracias por compartir tu opinion.');
      this.editandoResena.set(false);
      await this.cargarResenas(peliId);
    }
    this.enviandoResena.set(false);
  }

  // Elimina la resena del usuario logueado
  async eliminarMiResena(): Promise<void> {
    const res = this.miResena();
    if (!res) return;
    if (!confirm('Deseas eliminar tu opinion para esta pelicula?')) return;

    await this.resenaService.eliminarResena(res.id);
    this.miResena.set(null);
    this.comentarioInput.set('');
    this.estrellasSeleccionadas.set(5);
    this.editandoResena.set(false);
    await this.cargarResenas(this.peliculaId());
  }

  // Convierte un objeto Date a formato YYYY-MM-DD
  private formatearFechaKey(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
}