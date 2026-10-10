import { Component, computed, signal, inject, OnInit, OnDestroy } from '@angular/core';
import { PeliculaStore } from '../../pelicula.store';
import { PeliculaCard } from '../pelicula-card/pelicula-card';
import { Router } from '@angular/router';
import { Pelicula } from '../../core/models/pelicula.model';
import { AuthService } from '../../core/services/auth';
import { CompraStore } from '../../core/services/compra.store';
import { NotificacionService } from '../../core/services/notificacion.service';

// Componente principal de la cartelera publica del cine.
// Permite buscar peliculas por titulo, filtrar por genero, ver el Top 3 mas taquillero,
// explorar peliculas en preventa (RN-11) y proximos estrenos (RF-09).
@Component({
  imports: [PeliculaCard],
  selector: 'app-cartelera',
  styleUrl: './cartelera.css',
  templateUrl: './cartelera.html',
})
export class Cartelera implements OnInit, OnDestroy {
  protected readonly store = inject(PeliculaStore);
  private readonly router = inject(Router);
  readonly authService = inject(AuthService);
  private readonly compraStore = inject(CompraStore);
  private readonly notificacionService = inject(NotificacionService);

  // Listener para refrescar catalogo y notificaciones al volver a enfocar la ventana
  private focusHandler = async () => {
    await this.store.load();
    this.notificacionService.verificarCambiosPreventa(this.peliculas());
  };

  constructor() {
    // Al volver a la portada, se reinicia cualquier carrito inconcluso
    this.compraStore.limpiarCarrito();
  }

  async ngOnInit(): Promise<void> {
    this.compraStore.limpiarCarrito();
    await this.store.load();
    this.notificacionService.verificarCambiosPreventa(this.peliculas());
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', this.focusHandler);
    }
    // Si el usuario es empleado o admin, redirigir a sus paneles
    const rol = await this.authService.obtenerRol();
    if (rol === 'EMPLEADO') {
      this.router.navigate(['/perfil']);
      return;
    }
    if (rol === 'ADMIN') {
      this.router.navigate(['/admin']);
      return;
    }
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', this.focusHandler);
    }
  }

  // Atajos directos a las Signals del Store
  protected readonly peliculas = this.store.peliculas;
  protected readonly topPeliculas = this.store.topPeliculas;
  protected readonly cargando = this.store.cargando;

  // Peliculas en preventa anticipada (RN-11)
  readonly peliculasPreventa = computed(() => {
    return this.peliculas().filter(p => p.en_preventa === true);
  });

  // Proximos estrenos con fecha futura de debut en sala (RF-09)
  readonly proximosEstrenos = computed(() => {
    const hoyStr = new Date().toISOString().split('T')[0];
    return this.peliculas().filter(p => !p.en_preventa && p.fecha_estreno && p.fecha_estreno > hoyStr);
  });

  // Texto ingresado por el usuario en el buscador
  terminoBusqueda = signal<string>('');

  // Categoria de genero seleccionada para el filtro (o 'TODOS')
  generoSeleccionado = signal<string>('TODOS');

  // Computed Signal con los generos unicos presentes en la cartelera
  generosDisponibles = computed(() => {
    const todosLosGeneros = this.peliculas().flatMap((p) => p.generos);
    return ['TODOS', ...new Set(todosLosGeneros)];
  });

  // Computed Signal que filtra la cartelera activa por termino de busqueda y genero
  peliculasFiltradas = computed(() => {
    const termino = this.terminoBusqueda().toLowerCase().trim();
    const genero = this.generoSeleccionado();
    const hoyStr = new Date().toISOString().split('T')[0];

    return this.peliculas().filter((p) => {
      // Excluir preventas y proximos estrenos de la grilla de cartelera en emision
      if (p.en_preventa) return false;
      if (p.fecha_estreno && p.fecha_estreno > hoyStr) return false;

      const coincideTitulo = p.titulo.toLowerCase().includes(termino);
      const coincideGenero = genero === 'TODOS' || p.generos.includes(genero);
      return coincideTitulo && coincideGenero;
    });
  });

  // Actualiza el termino de busqueda reactivo
  onBuscar(evento: Event): void {
    const input = evento.target as HTMLInputElement;
    this.terminoBusqueda.set(input.value);
  }

  // Actualiza el genero seleccionado en la barra de filtros
  onSeleccionarGenero(genero: string): void {
    this.generoSeleccionado.set(genero);
  }

  // Navega a la vista de detalle de la pelicula seleccionada
  onPeliculaSeleccionada(pelicula: Pelicula): void {
    this.router.navigate(['/pelicula', pelicula.id]);
  }

  // Activa o cancela la alerta de preventa/estreno con la Web Notification API
  async toggleAlerta(pelicula: Pelicula, event?: Event): Promise<void> {
    if (event) {
      event.stopPropagation();
    }

    if (!this.authService.estaAutenticado()) {
      this.router.navigate(['/login']);
      return;
    }

    await this.notificacionService.toggleSuscripcion(pelicula.id, pelicula.titulo);
  }

  // Consulta si el usuario ya esta suscripto a los recordatorios de esta pelicula
  estaSuscrito(peliculaId: string): boolean {
    return this.notificacionService.estaSuscrito(peliculaId);
  }

  // Formatea la fecha de estreno en formato amigable (ej. "15 OCT")
  formatearFechaEstreno(fechaStr?: string): string {
    if (!fechaStr) return 'Proximamente';
    const partes = fechaStr.split('-');
    if (partes.length === 3) {
      const meses = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
      const dia = partes[2];
      const mesIndex = parseInt(partes[1], 10) - 1;
      return `${dia} ${meses[mesIndex] || ''}`;
    }
    return fechaStr;
  }
}
