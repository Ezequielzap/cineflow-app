import { Injectable, inject, signal } from '@angular/core';
import { SupabaseService } from './supabase';
import { AuthService } from './auth';

/**
 * Item de confiteria desglosado para verificacion de entrega por personal de mostrador.
 */
export interface ItemCandyValidacion {
  nombre_item: string;
  cantidad: number;
  subtotal: number;
}

/**
 * Modelo de datos unificado para la terminal de escaneo de acceso y retiro.
 * Soporta ordenes de compra comerciales y vouchers de fidelizacion.
 */
export interface OrdenValidacionUI {
  id: string;
  email_contacto: string;
  total: number;
  fecha_compra: string;
  qr_code: string;
  codigo_manual: string;
  pelicula_titulo: string;
  funcion_horario: string;
  butacas_texto: string;
  tiene_entradas: boolean;
  es_solo_candy: boolean;
  entrada_validada: boolean;
  fecha_validacion_entrada?: string | null;
  candy_entregado: boolean;
  fecha_validacion_candy?: string | null;
  items_candy: ItemCandyValidacion[];
  esCanjeRecompensa?: boolean;
  canjeRecompensaId?: string;
  recompensaNombre?: string;
}

/**
 * Servicio que respalda la terminal operativa de empleados y operadores de sala (`/perfil`).
 * Implementa la regla RN-13:
 * - Ciclo de vida y unicidad del QR: permite validar de forma atomica e independiente
 *   el acceso a sala y el retiro de confiteria, invalidando el codigo para usos posteriores.
 * - Registro de trazabilidad y auditoria inmutable (RN-15).
 */
@Injectable({
  providedIn: 'root'
})
export class EmpleadoService {
  private readonly supabase = inject(SupabaseService);
  private readonly authService = inject(AuthService);

  readonly ordenActual = signal<OrdenValidacionUI | null>(null);
  readonly buscando = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly mensajeExito = signal<string | null>(null);

  /**
   * Busca una orden de compra o voucher de fidelizacion por codigo QR o codigo manual alfanumerico.
   * @param termino Cadena de texto decodificada del QR o ingresada manualmente en el teclado.
   * @returns `true` si localizo una orden valida, `false` en caso contrario.
   */
  async buscarOrden(termino: string): Promise<boolean> {
    const limpio = termino.trim();
    if (!limpio) return false;

    this.buscando.set(true);
    this.error.set(null);
    this.mensajeExito.set(null);

    try {
      // 1. Buscar en órdenes de compra por qr_code o codigo_manual
      const { data: ordenes, error: errOrden } = await this.supabase
        .from('ordenes_compra')
        .select('*')
        .or(`qr_code.eq.${limpio},codigo_manual.ilike.${limpio}`)
        .limit(1);

      if (errOrden) throw errOrden;

      if (ordenes && ordenes.length > 0) {
        const o = ordenes[0];

        // Buscar items de candy asociados a esta orden
        const { data: itemsCandyDb } = await this.supabase
          .from('items_candy')
          .select('cantidad, subtotal, productos_candy(nombre)')
          .eq('orden_id', o.id);

        const itemsCandy: ItemCandyValidacion[] = (itemsCandyDb || []).map((ic: any) => ({
          nombre_item: ic.productos_candy?.nombre || 'Producto Candy Bar',
          cantidad: Number(ic.cantidad || 1),
          subtotal: Number(ic.subtotal || 0)
        }));

        // Buscar items de entrada asociados a esta orden
        const { data: itemsEntradaDb } = await this.supabase
          .from('items_entrada')
          .select('id')
          .eq('orden_id', o.id);

        const tieneItemsEntrada = Boolean(itemsEntradaDb && itemsEntradaDb.length > 0);
        const tituloTexto = (o.pelicula_titulo || '').toLowerCase();
        const butacasTexto = (o.butacas_texto || '').toLowerCase();
        const esSoloCandy = tituloTexto.includes('confitería') || 
                            tituloTexto.includes('candy bar') || 
                            butacasTexto.includes('confitería') || 
                            (!tieneItemsEntrada && itemsCandy.length > 0);
        const tieneEntradas = !esSoloCandy && (tieneItemsEntrada || (!butacasTexto.includes('confitería') && !tituloTexto.includes('confitería')));

        const ordenUI: OrdenValidacionUI = {
          id: o.id,
          email_contacto: o.email_contacto || 'No especificado',
          total: Number(o.total || 0),
          fecha_compra: o.fecha_compra || o.created_at,
          qr_code: o.qr_code,
          codigo_manual: o.codigo_manual,
          pelicula_titulo: esSoloCandy ? 'Candy Bar (Solo Confitería)' : (o.pelicula_titulo || 'Entrada de Cine'),
          funcion_horario: esSoloCandy ? 'Retiro en Mostrador' : (o.funcion_horario || 'Horario de Función'),
          butacas_texto: esSoloCandy ? 'Solo Confitería' : (o.butacas_texto || 'Entradas a sala'),
          tiene_entradas: tieneEntradas,
          es_solo_candy: esSoloCandy,
          entrada_validada: Boolean(o.entrada_validada),
          fecha_validacion_entrada: o.fecha_validacion_entrada,
          candy_entregado: Boolean(o.candy_entregado),
          fecha_validacion_candy: o.fecha_validacion_candy,
          items_candy: itemsCandy
        };

        this.ordenActual.set(ordenUI);
        return true;
      }

      // 2. Si no es orden de compra, buscar si es un Voucher de Recompensa (CANJE-...)
      if (limpio.toUpperCase().startsWith('CANJE-')) {
        const tokenLimpio = limpio.toUpperCase().replace('CANJE-', '');
        const { data: canjes, error: errCanje } = await this.supabase
          .from('canjes_recompensa')
          .select('*');

        if (!errCanje && canjes) {
          const encontrado = canjes.find((c: any) => 
            c.id.substring(0, 8).toUpperCase() === tokenLimpio || 
            c.id.toUpperCase() === tokenLimpio ||
            limpio.toUpperCase().includes(c.id.substring(0, 8).toUpperCase())
          );

          if (encontrado) {
            const tokenCorto = encontrado.id.substring(0, 8).toUpperCase();

            // Verificar si ya fue entregado en logs_auditoria
            const { data: logsPrevios } = await this.supabase
              .from('logs_auditoria')
              .select('fecha_hora')
              .eq('accion', 'VALIDAR_ENTREGA_CANDY')
              .ilike('detalle', `%${tokenCorto}%`)
              .limit(1);

            const yaEntregado = Boolean(logsPrevios && logsPrevios.length > 0);
            const fechaEntrega = yaEntregado ? logsPrevios![0].fecha_hora : null;

            const tipoLower = (encontrado.tipo_recompensa || '').toLowerCase();
            const esPremioEntrada = tipoLower.includes('entrada');
            const tieneEntradas = esPremioEntrada;
            const esSoloCandy = !esPremioEntrada;

            const ordenUI: OrdenValidacionUI = {
              id: encontrado.id,
              email_contacto: 'Beneficiario Programa Fidelización',
              total: 0,
              fecha_compra: encontrado.created_at,
              qr_code: limpio,
              codigo_manual: `CANJE-${tokenCorto}`,
              pelicula_titulo: esPremioEntrada ? 'VOUCHER DE ENTRADA FIDELIZACIÓN' : 'VOUCHER DE RECOMPENSA FIDELIZACIÓN',
              funcion_horario: 'Canje de Puntos',
              butacas_texto: esPremioEntrada ? '1 Entrada Gratuita' : 'Sin butacas (Premio)',
              tiene_entradas: tieneEntradas,
              es_solo_candy: esSoloCandy,
              entrada_validada: esPremioEntrada ? yaEntregado : true,
              fecha_validacion_entrada: esPremioEntrada ? fechaEntrega : null,
              candy_entregado: esPremioEntrada ? true : yaEntregado,
              fecha_validacion_candy: esPremioEntrada ? null : fechaEntrega,
              items_candy: [{
                nombre_item: encontrado.tipo_recompensa,
                cantidad: 1,
                subtotal: 0
              }],
              esCanjeRecompensa: true,
              canjeRecompensaId: encontrado.id,
              recompensaNombre: encontrado.tipo_recompensa
            };

            this.ordenActual.set(ordenUI);
            return true;
          }
        }
      }

      this.ordenActual.set(null);
      this.error.set(`No se encontró ninguna compra o voucher válido con el código: "${limpio}".`);
      return false;
    } catch (e: any) {
      console.error('Error buscando orden:', e);
      this.ordenActual.set(null);
      this.error.set('Error de red al consultar el ticket. Verificá la conexión.');
      return false;
    } finally {
      this.buscando.set(false);
    }
  }

  /**
   * Valida y autoriza el acceso fisico a sala de forma independiente (RN-13).
   * Invalida el QR para el concepto de entradas a sala y registra log inmutable de auditoria (RN-15).
   * @param orden Datos de la orden en verificacion.
   * @returns `true` si la validacion fue exitosa, `false` si ya estaba validada o fallo.
   */
  async validarEntradaSala(orden: OrdenValidacionUI): Promise<boolean> {
    if (orden.entrada_validada) {
      this.error.set(`Esta entrada ya fue validada el ${new Date(orden.fecha_validacion_entrada!).toLocaleString()}.`);
      return false;
    }

    try {
      const fechaNow = new Date().toISOString();
      const { error } = await this.supabase
        .from('ordenes_compra')
        .update({
          entrada_validada: true,
          fecha_validacion_entrada: fechaNow
        })
        .eq('id', orden.id);

      if (error) throw error;

      // Auditoría inmutable (RN-15)
      await this.registrarAuditoria('VALIDAR_ACCESO_SALA', 'ORDEN_COMPRA', `Orden: ${orden.codigo_manual} - Película: ${orden.pelicula_titulo}`);

      // Actualizar estado en la UI
      this.ordenActual.update(actual => actual ? {
        ...actual,
        entrada_validada: true,
        fecha_validacion_entrada: fechaNow
      } : null);

      this.mensajeExito.set('¡Acceso a sala confirmado exitosamente!');
      return true;
    } catch (e: any) {
      console.error('Error validando entrada:', e);
      this.error.set('No se pudo validar el acceso a sala.');
      return false;
    }
  }

  /**
   * Valida y confirma la entrega fisica de productos de confiteria en mostrador de forma independiente (RN-13).
   * Invalida el QR para retiro de candy y registra log inmutable de auditoria (RN-15).
   * @param orden Datos de la orden o voucher en entrega.
   * @returns `true` si la entrega fue registrada con exito, `false` en caso contrario.
   */
  async validarEntregaCandy(orden: OrdenValidacionUI): Promise<boolean> {
    if (orden.candy_entregado) {
      this.error.set(`Este pedido de Candy Bar ya fue entregado el ${new Date(orden.fecha_validacion_candy!).toLocaleString()}.`);
      return false;
    }

    try {
      const fechaNow = new Date().toISOString();
      
      if (!orden.esCanjeRecompensa) {
        const { error } = await this.supabase
          .from('ordenes_compra')
          .update({
            candy_entregado: true,
            fecha_validacion_candy: fechaNow
          })
          .eq('id', orden.id);

        if (error) throw error;
      }

      // Auditoría inmutable (RN-15)
      await this.registrarAuditoria('VALIDAR_ENTREGA_CANDY', 'CANDY_BAR', `Orden/Voucher: ${orden.codigo_manual} - Items entregados`);

      // Actualizar estado en la UI
      this.ordenActual.update(actual => actual ? {
        ...actual,
        candy_entregado: true,
        fecha_validacion_candy: fechaNow
      } : null);

      this.mensajeExito.set('¡Entrega de Candy Bar confirmada con éxito!');
      return true;
    } catch (e: any) {
      console.error('Error validando candy:', e);
      this.error.set('No se pudo registrar la entrega de confitería.');
      return false;
    }
  }

  limpiarSeleccion(): void {
    this.ordenActual.set(null);
    this.error.set(null);
    this.mensajeExito.set(null);
  }

  private async registrarAuditoria(accion: string, entidad: string, detalle: string): Promise<void> {
    try {
      const u = this.authService.usuario();
      await this.supabase.from('logs_auditoria').insert({
        usuario_id: u?.id || null,
        accion,
        entidad,
        detalle
      });
    } catch (err) {
      console.warn('Error registrando log de auditoría:', err);
    }
  }
}
