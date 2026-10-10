import { Injectable, inject, signal } from '@angular/core';
import { SupabaseService } from './supabase';
import { AuthService } from './auth';
import { Recompensa, CanjeRecompensa } from '../models/recompensa.model';

/**
 * Servicio que administra el programa de fidelizacion de clientes y canje de beneficios (RN-10).
 * Permite consultar el catalogo de premios, revisar el historial de canjes con su trazabilidad
 * y procesar nuevas solicitudes de canje debitando puntos y emitiendo vouchers alfanumericos.
 */
@Injectable({
  providedIn: 'root'
})
export class RecompensaService {
  /** Inyeccion del cliente de Supabase */
  private readonly supabase = inject(SupabaseService);

  /** Inyeccion del servicio de autenticacion para consultar y actualizar saldos de puntos */
  private readonly authService = inject(AuthService);

  /** Signal reactiva con las recompensas activas disponibles en el catalogo */
  readonly recompensas = signal<Recompensa[]>([]);

  /** Signal reactiva con el historial de canjes del usuario autenticado */
  readonly misCanjes = signal<CanjeRecompensa[]>([]);

  /** Signal de estado que indica si hay una consulta en curso */
  readonly cargando = signal<boolean>(false);

  /** Signal que contiene mensajes de error en caso de fallo */
  readonly error = signal<string | null>(null);

  /**
   * Carga el catalogo de recompensas desde Supabase.
   * Si no hay tabla dedicada o esta vacia, recurre a los productos de candy que posean costo en puntos.
   */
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

      // 2. Si no hay tabla 'recompensas', buscamos productos_candy con costo_puntos > 0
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

  /**
   * Carga el historial cronologico de canjes del usuario actual.
   * Cruza la informacion con los logs de auditoria para verificar si el beneficio ya fue entregado por el personal.
   * @param userId UUID del cliente titular.
   */
  async cargarMisCanjes(userId: string): Promise<void> {
    try {
      const { data, error } = await this.supabase
        .from('canjes_recompensa')
        .select('*')
        .eq('usuario_id', userId)
        .order('created_at', { ascending: false });

      if (!error && data) {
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

  /**
   * Procesa la transaccion de canje de una recompensa para el cliente logueado.
   * Valida saldo suficiente, descuenta puntos de la base de datos, registra el canje y genera el voucher alfanumerico.
   * @param recompensa Beneficio a canjear.
   * @returns Resultado de la operacion con mensaje y codigo de voucher emitido.
   */
  async canjearRecompensa(recompensa: Recompensa): Promise<{ exito: boolean; mensaje: string; voucher?: string }> {
    const usuario = this.authService.usuario();
    if (!usuario) {
      return { exito: false, mensaje: 'Debes iniciar sesion para realizar un canje.' };
    }

    const puntosNecesarios = recompensa.puntos_requeridos || recompensa.costo_puntos || 0;
    const puntosActuales = this.authService.puntosFidelidad();

    if (puntosActuales < puntosNecesarios) {
      return {
        exito: false,
        mensaje: `Puntos insuficientes. Tenes ${puntosActuales} pts y necesitas ${puntosNecesarios} pts.`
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
        console.warn('Aviso: el canje se proceso pero fallo el registro en canjes_recompensa:', errCanje);
      }

      // 3. Refrescar puntos en el AuthService para actualizar la barra superior en tiempo real
      await this.authService.refrescarPuntos();

      // 4. Refrescar lista de canjes
      await this.cargarMisCanjes(usuario.id);

      return {
        exito: true,
        mensaje: `Canje realizado con exito. Canjeaste "${recompensa.nombre}".`,
        voucher: tokenVoucher
      };
    } catch (e: any) {
      console.error('Error procesando canje:', e);
      return {
        exito: false,
        mensaje: e?.message || 'Ocurrio un error al procesar el canje.'
      };
    }
  }
}
