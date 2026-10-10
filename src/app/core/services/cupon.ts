import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase';
import { Cupon } from '../models/cupon.model';

/**
 * Resultado estructurado devuelto tras la evaluacion de un codigo de cupon.
 */
export interface ValidacionCuponResultado {
  /** Indica si el cupon es valido y aplicable al checkout actual */
  valido: boolean;
  /** Datos completos del cupon validado (si resulto exitoso) */
  cupon?: Cupon;
  /** Causa descriptiva del rechazo del beneficio en caso de no ser aplicable */
  mensajeError?: string;
}

/**
 * Servicio encargado de la validacion y consulta de cupones comerciales de descuento.
 * Aplica estrictamente en tiempo de ejecucion:
 * - RN-08: Cupon de bienvenida para primera compra de usuarios registrados.
 * - RN-09: Cupones restringidos por edad (mayores de 50 anos validados por fecha de nacimiento).
 */
@Injectable({
  providedIn: 'root'
})
export class CuponService {
  /** Inyeccion del cliente de Supabase */
  private readonly supabase = inject(SupabaseService);

  /**
   * Valida un codigo de cupon ingresado por el usuario contra las reglas comerciales vigentes.
   * @param codigo Texto alfanumerico del cupon ingresado.
   * @param usuarioId UUID del usuario autenticado (requerido para cupones de primera compra).
   * @param edadComprador Edad calculada del cliente en anos cumplidos (requerida para cupones senior).
   * @returns Promesa con el resultado de la validacion (`ValidacionCuponResultado`).
   */
  async validarCupon(
    codigo: string,
    usuarioId?: string | null,
    edadComprador?: number | null
  ): Promise<ValidacionCuponResultado> {
    const codLimpio = codigo.trim().toUpperCase();
    if (!codLimpio) {
      return { valido: false, mensajeError: 'Ingresa un codigo de cupon valido.' };
    }

    // 1. Consultar el cupon activo en Supabase
    const { data: cupon, error } = await this.supabase
      .from('cupones')
      .select('*')
      .ilike('codigo', codLimpio)
      .eq('activo', true)
      .maybeSingle();

    if (error || !cupon) {
      return { valido: false, mensajeError: 'Codigo de cupon inexistente o inactivo.' };
    }

    // 2. Regla RN-08: Cupon de Primera Compra
    if (cupon.tipo === 'PRIMERA_COMPRA') {
      if (!usuarioId) {
        return {
          valido: false,
          mensajeError: `El cupon ${cupon.codigo} de bienvenida requiere iniciar sesion con tu cuenta de usuario.`
        };
      }

      // Comprobar en tiempo real si el usuario ya posee compras pagadas
      const { count, error: errOrdenes } = await this.supabase
        .from('ordenes_compra')
        .select('*', { count: 'exact', head: true })
        .eq('usuario_id', usuarioId)
        .eq('estado', 'PAGADA');

      if (!errOrdenes && count && count > 0) {
        return {
          valido: false,
          mensajeError: `El cupon ${cupon.codigo} es exclusivo para tu primera compra y ya contas con compras registradas.`
        };
      }
    }

    // 3. Regla RN-09: Cupon Exclusivo para Mayores de 50 Anos
    if (cupon.tipo === 'MAYOR_50') {
      if (edadComprador === null || edadComprador === undefined) {
        return {
          valido: false,
          mensajeError: `El cupon ${cupon.codigo} requiere completar tu fecha de nacimiento en el formulario para validar la edad.`
        };
      }

      if (edadComprador < 50) {
        return {
          valido: false,
          mensajeError: `El cupon ${cupon.codigo} requiere que el titular tenga 50 anos o mas (edad ingresada: ${edadComprador} anos).`
        };
      }
    }

    return {
      valido: true,
      cupon: cupon as Cupon
    };
  }

  /**
   * Obtiene todos los cupones activos de la base de datos ordenados por porcentaje de descuento.
   * @returns Array de cupones vigentes.
   */
  async obtenerCuponesActivos(): Promise<Cupon[]> {
    const { data } = await this.supabase
      .from('cupones')
      .select('*')
      .eq('activo', true)
      .order('porcentaje_descuento', { ascending: false });

    return (data as Cupon[]) || [];
  }
}
