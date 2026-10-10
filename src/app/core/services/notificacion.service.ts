import { Injectable, signal } from '@angular/core';

/**
 * Servicio encargado de la integracion con la API nativa de Notificaciones del navegador (Web Notification API).
 * Permite a los clientes suscribirse a alertas de preventa y estrenos cinematograficos,
 * gestionando permisos de sistema y persistiendo el estado en `localStorage`.
 */
@Injectable({
  providedIn: 'root'
})
export class NotificacionService {
  /** Clave de persistencia para el conjunto de identificadores de peliculas suscriptas */
  private readonly STORAGE_KEY = 'cineflow_alertas_estrenos';

  /** Clave de persistencia para registrar las preventas que ya dispararon notificacion */
  private readonly NOTIFICADAS_KEY = 'cineflow_preventas_notificadas';

  /** Signal reactiva que indica si el navegador actual soporta la Web Notification API */
  readonly esSoportado = signal<boolean>(false);

  /** Signal reactiva que refleja el estado de permiso del usuario ('default' | 'granted' | 'denied') */
  readonly permiso = signal<NotificationPermission>('default');

  /** Signal reactiva con el conjunto (Set) de IDs de peliculas suscriptas */
  readonly suscripciones = signal<Set<string>>(new Set<string>());

  /**
   * Inicializa el servicio, detecta la compatibilidad del navegador y recupera suscripciones guardadas.
   */
  constructor() {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      this.esSoportado.set(true);
      this.permiso.set(Notification.permission);
      this.cargarSuscripciones();
    }
  }

  /**
   * Carga el listado de suscripciones desde `localStorage`.
   */
  private cargarSuscripciones(): void {
    try {
      const raw = localStorage.getItem(this.STORAGE_KEY);
      if (raw) {
        const ids = JSON.parse(raw) as string[];
        this.suscripciones.set(new Set(ids));
      }
    } catch {
      this.suscripciones.set(new Set());
    }
  }

  /**
   * Guarda el conjunto de suscripciones actuales en `localStorage`.
   */
  private guardarSuscripciones(): void {
    try {
      const arr = Array.from(this.suscripciones());
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(arr));
    } catch {
      // Ignorar errores de almacenamiento local
    }
  }

  /**
   * Recupera el conjunto de IDs de peliculas que ya fueron notificadas para evitar spam.
   */
  private obtenerNotificadas(): Set<string> {
    try {
      const raw = localStorage.getItem(this.NOTIFICADAS_KEY);
      return raw ? new Set(JSON.parse(raw)) : new Set();
    } catch {
      return new Set();
    }
  }

  /**
   * Registra una pelicula como ya notificada en el almacenamiento local.
   * @param peliculaId UUID de la obra cinematografica.
   */
  private marcarNotificada(peliculaId: string): void {
    try {
      const set = this.obtenerNotificadas();
      set.add(peliculaId);
      localStorage.setItem(this.NOTIFICADAS_KEY, JSON.stringify(Array.from(set)));
    } catch {
      // Ignorar
    }
  }

  /**
   * Verifica si el usuario posee una suscripcion activa de recordatorio para una pelicula.
   * @param peliculaId UUID de la pelicula a consultar.
   * @returns `true` si la pelicula esta en el set de suscripciones, `false` en caso contrario.
   */
  estaSuscrito(peliculaId: string): boolean {
    return this.suscripciones().has(peliculaId);
  }

  /**
   * Alterna (activa o desactiva) la suscripcion de recordatorio para una pelicula.
   * Si se activa, solicita permiso si fuese necesario y emite una notificacion de confirmacion.
   * @param peliculaId UUID de la pelicula.
   * @param tituloPelicula Nombre comercial de la cinta.
   * @returns `true` si quedo suscripto, `false` si se cancelo la alerta.
   */
  async toggleSuscripcion(peliculaId: string, tituloPelicula: string): Promise<boolean> {
    const set = new Set(this.suscripciones());
    if (set.has(peliculaId)) {
      set.delete(peliculaId);
      this.suscripciones.set(set);
      this.guardarSuscripciones();
      return false; // Alerta cancelada
    } else {
      set.add(peliculaId);
      this.suscripciones.set(set);
      this.guardarSuscripciones();
      await this.notificarRecordatorioActivado(tituloPelicula);
      return true; // Alerta activada
    }
  }

  /**
   * Solicita interactivamente el permiso del sistema operativo al usuario para mostrar notificaciones.
   * @returns `true` si el permiso fue concedido ('granted'), `false` en caso contrario.
   */
  async solicitarPermiso(): Promise<boolean> {
    if (!this.esSoportado()) {
      return false;
    }

    try {
      const resultado = await Notification.requestPermission();
      this.permiso.set(resultado);
      return resultado === 'granted';
    } catch {
      return false;
    }
  }

  /**
   * Dispara una notificacion web nativa en el sistema operativo.
   * @param titulo Encabezado de la notificacion.
   * @param opciones Opciones adicionales (cuerpo de texto, icono, tag identificador).
   * @returns `true` si se pudo instanciar la notificacion.
   */
  enviarNotificacion(titulo: string, opciones?: { body?: string; icon?: string; tag?: string }): boolean {
    if (!this.esSoportado() || this.permiso() !== 'granted') {
      return false;
    }

    try {
      const notif = new Notification(titulo, {
        body: opciones?.body ?? '',
        icon: opciones?.icon ?? '/logo.png',
        tag: opciones?.tag ?? 'cineflow-alerta'
      });

      notif.onclick = () => {
        if (typeof window !== 'undefined') {
          window.focus();
        }
        notif.close();
      };

      return true;
    } catch {
      return false;
    }
  }

  /**
   * Emite una notificacion nativa confirmando la activacion de la alerta para una pelicula.
   * @param tituloPelicula Titulo de la pelicula suscripta.
   */
  async notificarRecordatorioActivado(tituloPelicula: string): Promise<boolean> {
    let concedido = this.permiso() === 'granted';
    if (!concedido) {
      concedido = await this.solicitarPermiso();
    }

    if (concedido) {
      return this.enviarNotificacion('CineFlow: Recordatorio Activado', {
        body: `Te avisaremos en cuanto se habilite la preventa o funciones para "${tituloPelicula}".`,
        icon: '/logo.png',
        tag: `recordatorio-${tituloPelicula}`
      });
    }

    return false;
  }

  /**
   * Emite una notificacion de preventa habilitada con precio promocional.
   * @param tituloPelicula Nombre de la pelicula.
   * @param precioPreventa Tarifa bonificada opcional.
   */
  async emitirNotificacionPreventa(tituloPelicula: string, precioPreventa?: number | null): Promise<boolean> {
    let concedido = this.permiso() === 'granted';
    if (!concedido) {
      concedido = await this.solicitarPermiso();
    }

    if (concedido) {
      const precioTexto = precioPreventa ? ` a precio promocional de $${precioPreventa.toLocaleString('es-AR')}` : '';
      return this.enviarNotificacion('CineFlow: ¡Preventa Habilitada!', {
        body: `¡Ya podes comprar tus entradas para "${tituloPelicula}"${precioTexto}! Asegura tu lugar antes del estreno.`,
        icon: '/logo.png',
        tag: `preventa-${tituloPelicula}`
      });
    }

    return false;
  }

  /**
   * Emite una notificacion informando el estreno en salas de una pelicula suscripta.
   * @param tituloPelicula Titulo de la pelicula estrenada.
   */
  async emitirNotificacionEstreno(tituloPelicula: string): Promise<boolean> {
    let concedido = this.permiso() === 'granted';
    if (!concedido) {
      concedido = await this.solicitarPermiso();
    }

    if (concedido) {
      return this.enviarNotificacion('CineFlow: ¡Gran Estreno Disponible!', {
        body: `Ya podes conseguir tus entradas para "${tituloPelicula}". ¡Reserva tus mejores butacas ahora!`,
        icon: '/logo.png',
        tag: `estreno-${tituloPelicula}`
      });
    }

    return false;
  }

  /**
   * Evalua una lista de peliculas y emite notificaciones automaticas para aquellas obras en preventa
   * a las que el usuario este suscripto y aun no hayan sido alertadas.
   * @param peliculas Coleccion de peliculas a verificar.
   */
  verificarCambiosPreventa(peliculas: { id: string; titulo: string; en_preventa?: boolean; precio_preventa?: number | null }[]): void {
    const notificadas = this.obtenerNotificadas();
    for (const p of peliculas) {
      if (p.en_preventa && this.estaSuscrito(p.id) && !notificadas.has(p.id)) {
        this.emitirNotificacionPreventa(p.titulo, p.precio_preventa);
        this.marcarNotificada(p.id);
      }
    }
  }
}
