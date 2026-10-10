//Redirige a empleados (/perfil) y administradores (/admin) a sus paneles correspondientes si intentan ingresar a la tienda o cartelera.

import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth';

/**
 * Functional Route Guard (`CanActivateFn`) para las vistas publicas y de cliente.
 * Evita que empleados o administradores naveguen por la cartelera comercial o checkout,
 * redirigiendolos de forma transparente a sus paneles operativos correspondientes:
 * - Empleado -> `/perfil` (Terminal de validacion QR).
 * - Admin -> `/admin` (Panel de Control Ejecutivo).
 * Clientes regulares y usuarios anonimos continuan libremente.
 */
export const clienteGuard: CanActivateFn = async (route, state) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  const rol = await authService.obtenerRol();

  // Si es empleado, redirige directamente a su terminal de control QR en /perfil
  if (rol === 'EMPLEADO') {
    return router.createUrlTree(['/perfil']);
  }

  // Si es administrador, redirige al panel de administracion ejecutiva
  if (rol === 'ADMIN') {
    return router.createUrlTree(['/admin']);
  }

  // Visitantes no autenticados y clientes regulares tienen acceso al portal comercial
  return true;
};
