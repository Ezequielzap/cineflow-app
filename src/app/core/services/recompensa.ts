import { Injectable, inject, signal } from '@angular/core';
import { SupabaseService } from './supabase';
import { AuthService } from './auth';
import { Recompensa, CanjeRecompensa } from '../models/recompensa.model';

@Injectable({
  providedIn: 'root'
})
export class RecompensaService {
  private readonly supabase = inject(SupabaseService);
  private readonly authService = inject(AuthService);

  readonly recompensas = signal<Recompensa[]>([]);
  readonly misCanjes = signal<CanjeRecompensa[]>([]);
  readonly cargando = signal<boolean>(false);
  readonly error = signal<string | null>(null);

  // Carga el catálogo de recompensas disponibles
  async cargarRecompensas(): Promise<void> {
    this.cargando.set(true);
    this.error.set(null);

    try {
      // 1. Intentamos leer de la tabla 'recompensas'
      const { data: recData, error: errRec } = await this.supabase
        .from('recompensas')
        .select('*');

      if (!errRec && recData && recData.length > 0) {
        const mapeados: Recompensa[] = recData.map(r => ({
          id: r.id,
          nombre: r.nombre,
          descripcion: r.descripcion || '',
          puntos_requeridos: r.puntos_requeridos ?? r.costo_puntos ?? 0,
          costo_puntos: r.costo_puntos ?? r.puntos_requeridos ?? 0,
          imagen_url: r.imagen_url || '',
          categoria: r.categoria || 'PREMIOS',
          activo: r.activo ?? true
        }));
        this.recompensas.set(mapeados);
        return;
      }

      // 2. Si no hay tabla 'recompensas' o está vacía, buscamos productos_candy con costo_puntos > 0
      const { data: candyData, error: errCandy } = await this.supabase
        .from('productos_candy')
        .select('*')
        .gt('costo_puntos', 0)
        .order('costo_puntos', { ascending: true });

      if (!errCandy && candyData && candyData.length > 0) {
        const mapeados: Recompensa[] = candyData.map(c => ({
          id: c.id,
          nombre: c.nombre,
          descripcion: c.descripcion || '',
          puntos_requeridos: c.costo_puntos,
          costo_puntos: c.costo_puntos,
          imagen_url: c.imagen_url,
          categoria: c.categoria || 'CANDY',
          activo: c.activo
        }));
        this.recompensas.set(mapeados);
      } else {
        this.recompensas.set([]);
      }
    } catch (e: any) {
      console.warn('Error cargando recompensas:', e);
      this.error.set('No se pudieron cargar las recompensas.');
    } finally {
      this.cargando.set(false);
    }
  }

  // Carga el historial de canjes del usuario actual desde public.canjes_recompensa
  async cargarMisCanjes(userId: string): Promise<void> {
    try {
      const { data, error } = await this.supabase
        .from('canjes_recompensa')
        .select('*')
        .eq('usuario_id', userId)
        .order('created_at', { ascending: false });

      if (!error && data) {
        // Consultar los logs de auditoría para determinar cuáles ya fueron validados y entregados
        const { data: logs } = await this.supabase
          .from('logs_auditoria')
          .select('detalle, fecha_hora')
          .eq('accion', 'VALIDAR_ENTREGA_CANDY');

        const canjesConEstado: CanjeRecompensa[] = data.map((c: any) => {
          const tokenCorto = c.id.substring(0, 8).toUpperCase();
          const logMatch = (logs || []).find((l: any) => l.detalle && l.detalle.toUpperCase().includes(tokenCorto));

          return {
            ...c,
            entregado: Boolean(c.entregado || !!logMatch),
            fecha_entrega: c.fecha_entrega || logMatch?.fecha_hora || null
          };
        });

        this.misCanjes.set(canjesConEstado);
      }
    } catch (e) {
      console.error('Error cargando historial de canjes:', e);
    }
  }

  // Procesa el canje de una recompensa para el usuario autenticado
  async canjearRecompensa(recompensa: Recompensa): Promise<{ exito: boolean; mensaje: string; voucher?: string }> {
    const usuario = this.authService.usuario();
    if (!usuario) {
      return { exito: false, mensaje: 'Debés iniciar sesión para realizar un canje.' };
    }

    const puntosNecesarios = recompensa.puntos_requeridos || recompensa.costo_puntos || 0;
    const puntosActuales = this.authService.puntosFidelidad();

    if (puntosActuales < puntosNecesarios) {
      return {
        exito: false,
        mensaje: `Puntos insuficientes. Tenés ${puntosActuales} pts y necesitás ${puntosNecesarios} pts.`
      };
    }

    const nuevoSaldo = puntosActuales - puntosNecesarios;
    const tokenVoucher = `CANJE-${Date.now()}-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

    try {
      // 1. Actualizar el saldo de puntos en la tabla usuarios
      const { error: errUpdate } = await this.supabase
        .from('usuarios')
        .update({ puntos_fidelidad: nuevoSaldo })
        .eq('id', usuario.id);

      if (errUpdate) {
        throw new Error('Error al actualizar los puntos del usuario: ' + errUpdate.message);
      }

      // 2. Registrar el canje en la tabla canjes_recompensa
      const { error: errCanje } = await this.supabase
        .from('canjes_recompensa')
        .insert({
          usuario_id: usuario.id,
          tipo_recompensa: recompensa.nombre,
          puntos_gastados: puntosNecesarios
        });

      if (errCanje) {
        console.warn('Aviso: el canje se procesó pero falló el registro en canjes_recompensa:', errCanje);
      }

      // 3. Refrescar puntos en el AuthService para actualizar el navbar en tiempo real
      await this.authService.refrescarPuntos();

      // 4. Refrescar lista de canjes
      await this.cargarMisCanjes(usuario.id);

      return {
        exito: true,
        mensaje: `¡Canje realizado con éxito! Canjeaste "${recompensa.nombre}".`,
        voucher: tokenVoucher
      };
    } catch (e: any) {
      console.error('Error procesando canje:', e);
      return {
        exito: false,
        mensaje: e?.message || 'Ocurrió un error al procesar el canje.'
      };
    }
  }
}
