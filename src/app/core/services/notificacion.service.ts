import { Injectable, signal } from '@angular/core';

@Injectable({
  providedIn: 'root'
})
export class NotificacionService {
  private readonly STORAGE_KEY = 'cineflow_alertas_estrenos';
  private readonly NOTIFICADAS_KEY = 'cineflow_preventas_notificadas';

  readonly esSoportado = signal<boolean>(false);
  readonly permiso = signal<NotificationPermission>('default');
  readonly suscripciones = signal<Set<string>>(new Set<string>());

  constructor() {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      this.esSoportado.set(true);
      this.permiso.set(Notification.permission);
      this.cargarSuscripciones();
    }
  }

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

  private guardarSuscripciones(): void {
    try {
      const arr = Array.from(this.suscripciones());
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(arr));
    } catch {
      // Ignorar errores de almacenamiento local
    }
  }

  private obtenerNotificadas(): Set<string> {
    try {
      const raw = localStorage.getItem(this.NOTIFICADAS_KEY);
      return raw ? new Set(JSON.parse(raw)) : new Set();
    } catch {
      return new Set();
    }
  }

  private marcarNotificada(peliculaId: string): void {
    try {
      const set = this.obtenerNotificadas();
      set.add(peliculaId);
      localStorage.setItem(this.NOTIFICADAS_KEY, JSON.stringify(Array.from(set)));
    } catch {
      // Ignorar
    }
  }

  estaSuscrito(peliculaId: string): boolean {
    return this.suscripciones().has(peliculaId);
  }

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

  async emitirNotificacionPreventa(tituloPelicula: string, precioPreventa?: number | null): Promise<boolean> {
    let concedido = this.permiso() === 'granted';
    if (!concedido) {
      concedido = await this.solicitarPermiso();
    }

    if (concedido) {
      const precioTexto = precioPreventa ? ` a precio promocional de $${precioPreventa.toLocaleString('es-AR')}` : '';
      return this.enviarNotificacion('CineFlow: ¡Preventa Habilitada!', {
        body: `¡Ya podés comprar tus entradas para "${tituloPelicula}"${precioTexto}! Asegurá tu lugar antes del estreno.`,
        icon: '/logo.png',
        tag: `preventa-${tituloPelicula}`
      });
    }

    return false;
  }

  async emitirNotificacionEstreno(tituloPelicula: string): Promise<boolean> {
    let concedido = this.permiso() === 'granted';
    if (!concedido) {
      concedido = await this.solicitarPermiso();
    }

    if (concedido) {
      return this.enviarNotificacion('CineFlow: ¡Gran Estreno Disponible!', {
        body: `Ya podés conseguir tus entradas para "${tituloPelicula}". ¡Reservá tus mejores butacas ahora!`,
        icon: '/logo.png',
        tag: `estreno-${tituloPelicula}`
      });
    }

    return false;
  }

  // Verifica películas suscriptas que pasaron a estar en preventa activa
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
