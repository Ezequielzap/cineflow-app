import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase';
import { Cupon } from '../models/cupon.model';

export interface ValidacionCuponResultado {
  valido: boolean;
  cupon?: Cupon;
  mensajeError?: string;
}

@Injectable({
  providedIn: 'root'
})
export class CuponService {
  private readonly supabase = inject(SupabaseService);

  // Valida un cupón contra la tabla 'cupones' en Supabase aplicando las reglas RN-08 y RN-09
  async validarCupon(
    codigo: string,
    usuarioId?: string | null,
    edadComprador?: number | null
  ): Promise<ValidacionCuponResultado> {
    const codLimpio = codigo.trim().toUpperCase();
    if (!codLimpio) {
      return { valido: false, mensajeError: 'Ingresá un código de cupón válido.' };
    }

    // 1. Consultar el cupón activo en Supabase
    const { data: cupon, error } = await this.supabase
      .from('cupones')
      .select('*')
      .ilike('codigo', codLimpio)
      .eq('activo', true)
      .maybeSingle();

    if (error || !cupon) {
      return { valido: false, mensajeError: 'Código de cupón inexistente o inactivo.' };
    }

    // 2. Regla RN-08: Cupón de Primera Compra
    if (cupon.tipo === 'PRIMERA_COMPRA') {
      if (!usuarioId) {
        return {
          valido: false,
          mensajeError: `El cupón ${cupon.codigo} de bienvenida requiere iniciar sesión con tu cuenta de usuario.`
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
          mensajeError: `El cupón ${cupon.codigo} es exclusivo para tu primera compra y ya contás con compras registradas.`
        };
      }
    }

    // 3. Regla RN-09: Cupón Exclusivo para Mayores de 50 Años
    if (cupon.tipo === 'MAYOR_50') {
      if (edadComprador === null || edadComprador === undefined) {
        return {
          valido: false,
          mensajeError: `El cupón ${cupon.codigo} requiere completar tu fecha de nacimiento en el formulario para validar la edad.`
        };
      }

      if (edadComprador < 50) {
        return {
          valido: false,
          mensajeError: `El cupón ${cupon.codigo} requiere que el titular tenga 50 años o más (edad ingresada: ${edadComprador} años).`
        };
      }
    }

    return {
      valido: true,
      cupon: cupon as Cupon
    };
  }

  // Obtiene los cupones activos de la base de datos
  async obtenerCuponesActivos(): Promise<Cupon[]> {
    const { data } = await this.supabase
      .from('cupones')
      .select('*')
      .eq('activo', true)
      .order('porcentaje_descuento', { ascending: false });

    return (data as Cupon[]) || [];
  }
}
