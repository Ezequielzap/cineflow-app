import { Component, computed, effect, inject, input, signal, OnInit, OnDestroy } from '@angular/core';
import { RouterLink, Router } from '@angular/router';
import { PeliculaStore } from '../../pelicula.store';
import { FuncionService } from '../../core/services/funcion';
import { Funcion } from '../../core/models/funcion.model';
import { ResenaService, Resena } from '../../core/services/resena';
import { AuthService } from '../../core/services/auth';
import { DatePipe, DecimalPipe, UpperCasePipe } from '@angular/common';

export interface DiaOpcion {
  fechaKey: string;        // "2026-10-07"
  diaNombre: string;       // "HOY", "JUE", "VIE", etc.
  fechaCorta: string;      // "8/OCT"
  esHoy: boolean;
}

export interface GrupoExperiencia {
  clave: string;
  formato: string;
  idioma: string;
  precioBase: number;
  funciones: Funcion[];
}

@Component({
  selector: 'app-pelicula-detail',
  imports: [RouterLink, DatePipe, DecimalPipe, UpperCasePipe],
  templateUrl: './pelicula-detail.html',
  styleUrl: './pelicula-detail.css',
})
export class PeliculaDetail implements OnInit, OnDestroy {

  peliculaId = input.required<string>();

  private readonly store = inject(PeliculaStore);
  private readonly funcionService = inject(FuncionService);
  private readonly resenaService = inject(ResenaService);
  readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  // Película activa buscada en memoria
  pelicula = computed(() => this.store.find(this.peliculaId()));

  // Atajos directos a las Signals de funciones
  funciones = this.funcionService.funciones;
  cargandoFunciones = this.funcionService.cargando;

  // Signal para la fecha seleccionada (por defecto hoy)
  readonly diaSeleccionado = signal<string>(this.formatearFechaKey(new Date()));

  // Signal para la función que el usuario seleccione
  funcionSeleccionada = signal<Funcion | null>(null);

  // Estados de Reseñas y Calificaciones (RF-08, RF-32)
  readonly resenas = signal<Resena[]>([]);
  readonly cargandoResenas = signal<boolean>(true);
  readonly esComprador = signal<boolean>(false);
  readonly miResena = signal<Resena | null>(null);

  // Formulario de Calificación
  readonly estrellasSeleccionadas = signal<number>(5);
  readonly estrellasHover = signal<number>(0);
  readonly comentarioInput = signal<string>('');
  readonly enviandoResena = signal<boolean>(false);
  readonly mensajeResenaExito = signal<string | null>(null);
  readonly mensajeResenaError = signal<string | null>(null);
  readonly editandoResena = signal<boolean>(false);

  // Métricas de Calificaciones
  readonly promedioCalificacion = computed<string | null>(() => {
    const list = this.resenas();
    if (!list || list.length === 0) return null;
    const suma = list.reduce((acum, r) => acum + r.estrellas, 0);
    return (suma / list.length).toFixed(1);
  });

  readonly totalCalificaciones = computed<number>(() => this.resenas().length);

  // Generador dinámico de los próximos 7 días estilo Cinemark / Hoyts (adaptado a preventas)
  readonly diasDisponibles = computed<DiaOpcion[]>(() => {
    const p = this.pelicula();
    const lista: DiaOpcion[] = [];
    const diasSemanaNombres = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'];
    const mesesNombres = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
    
    let base = new Date();
    let esPreventaFutura = false;

    // Si es preventa y tiene fecha_estreno futura, las fechas arrancan en el día del estreno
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

  // Agrupación de funciones por Formato e Idioma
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
    effect(async () => {
      const id = this.peliculaId();
      if (id) {
        this.funcionService.cargarPorPelicula(id);
        await this.cargarResenas(id);
        await this.verificarPermisoResena();
      }
    });

    // Sincroniza el día seleccionado con el primer día habilitado (ej. fecha de estreno si es preventa)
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

  // Carga de opiniones y cálculo de estado del usuario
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

  // Solo compradores con órdenes PAGADAS de esta película pueden calificar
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

  seleccionarDia(fechaKey: string): void {
    this.diaSeleccionado.set(fechaKey);
    const actual = this.funcionSeleccionada();
    if (actual && this.formatearFechaKey(new Date(actual.fecha_hora_inicio)) !== fechaKey) {
      this.funcionSeleccionada.set(null);
    }
  }

  onSeleccionarFuncion(funcion: Funcion): void {
    this.funcionSeleccionada.set(funcion);
  }

  irASeleccionButacas(): void {
    const seleccion = this.funcionSeleccionada();
    if (!seleccion) return;
    this.router.navigate(['/butacas', seleccion.id]);
  }

  // Interacción del selector de estrellas
  setHover(val: number): void {
    this.estrellasHover.set(val);
  }

  setCalificacion(val: number): void {
    this.estrellasSeleccionadas.set(val);
  }

  // Enviar reseña
  async enviarResena(): Promise<void> {
    const user = this.authService.usuario();
    const peliId = this.peliculaId();
    if (!user || !peliId) return;

    const comentario = this.comentarioInput().trim();
    if (!comentario) {
      this.mensajeResenaError.set('Por favor escribí una opinión o comentario sobre la película.');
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
      this.mensajeResenaError.set('Ocurrió un error al guardar tu reseña.');
    } else {
      this.mensajeResenaExito.set(existenteId ? '¡Tu opinión fue actualizada con éxito!' : '¡Gracias por compartir tu opinión!');
      this.editandoResena.set(false);
      await this.cargarResenas(peliId);
    }
    this.enviandoResena.set(false);
  }

  async eliminarMiResena(): Promise<void> {
    const res = this.miResena();
    if (!res) return;
    if (!confirm('¿Deseás eliminar tu opinión para esta película?')) return;

    await this.resenaService.eliminarResena(res.id);
    this.miResena.set(null);
    this.comentarioInput.set('');
    this.estrellasSeleccionadas.set(5);
    this.editandoResena.set(false);
    await this.cargarResenas(this.peliculaId());
  }

  private formatearFechaKey(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
}