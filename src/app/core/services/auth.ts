import { Injectable, inject, signal, computed } from '@angular/core';
import { SupabaseService } from './supabase';
import { User } from '@supabase/supabase-js';
import { Router } from '@angular/router';

export interface RegistroUsuarioDTO {
  email: string;
  password: string;
  nombre: string;
  apellido: string;
  fechaNacimiento: string;
  tipoSangre: string;
  colorOjos: string;
  diasVacaciones: number;
}

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private supabaseService = inject(SupabaseService);

  // 1. Signal reactivo que guarda el usuario actualmente conectado
  private _usuario = signal<User | null>(null);

  // Lectura pública del usuario
  readonly usuario = this._usuario.asReadonly();

  // 2. Computed para saber rápidamente si hay alguien logueado
  readonly estaAutenticado = computed(() => this._usuario() !== null);

  private router = inject(Router);

  readonly puntosFidelidad = signal<number>(0);
  readonly rol = signal<'CLIENTE' | 'EMPLEADO' | 'ADMIN' | null>(null);

  readonly esEmpleado = computed(() => this.rol() === 'EMPLEADO' || this.rol() === 'ADMIN');
  readonly esAdmin = computed(() => this.rol() === 'ADMIN');

  private inicializacionPromise: Promise<void>;

  constructor() {
    this.inicializacionPromise = this.iniciarSesionActual();
  }

  // Verifica si ya había una sesión guardada en el navegador (Local Storage)
  private async iniciarSesionActual() {
    try {
      const { data: { session } } = await this.supabaseService.auth.getSession();
      this._usuario.set(session?.user ?? null);
      if (session?.user) {
        await this.refrescarPerfil();
        // Si el usuario es empleado o admin y entra en la raíz o login, redirigir a su panel
        const currentUrl = this.router.url;
        if (this.rol() === 'EMPLEADO' && (currentUrl === '/' || currentUrl === '' || currentUrl === '/login')) {
          this.router.navigate(['/perfil']);
        } else if (this.rol() === 'ADMIN' && (currentUrl === '/' || currentUrl === '' || currentUrl === '/login')) {
          this.router.navigate(['/admin']);
        }
      }
    } catch (e) {
      console.error('Error al inicializar sesión:', e);
    }

    // Escucha cambios en tiempo real (login, logout, token expirado)
    this.supabaseService.auth.onAuthStateChange(async (_event, session) => {
      this._usuario.set(session?.user ?? null);
      if (session?.user) {
        await this.refrescarPerfil();
        const currentUrl = this.router.url;
        if (this.rol() === 'EMPLEADO' && (currentUrl === '/' || currentUrl === '' || currentUrl === '/login')) {
          this.router.navigate(['/perfil']);
        } else if (this.rol() === 'ADMIN' && (currentUrl === '/' || currentUrl === '' || currentUrl === '/login')) {
          this.router.navigate(['/admin']);
        }
      } else {
        this.puntosFidelidad.set(0);
        this.rol.set(null);
      }
    });
  }

  // Esperar a que se termine la lectura inicial de la sesión almacenada
  async esperarSesion(): Promise<void> {
    await this.inicializacionPromise;
  }

  // Obtener el usuario una vez que la sesión inicial fue verificada
  async obtenerUsuario(): Promise<User | null> {
    await this.inicializacionPromise;
    return this._usuario();
  }

  // Consulta el saldo actualizado de puntos y el rol en la tabla usuarios
  async refrescarPerfil() {
    const u = this._usuario();
    if (!u) {
      this.puntosFidelidad.set(0);
      this.rol.set(null);
      return;
    }
    const { data } = await this.supabaseService
      .from('usuarios')
      .select('puntos_fidelidad, rol')
      .eq('id', u.id)
      .maybeSingle();

    if (data) {
      if (data.puntos_fidelidad !== undefined && data.puntos_fidelidad !== null) {
        this.puntosFidelidad.set(Number(data.puntos_fidelidad));
      }
      if (data.rol) {
        this.rol.set(data.rol as 'CLIENTE' | 'EMPLEADO' | 'ADMIN');
      }
    }
  }

  // Alias para compatibilidad con llamadas existentes
  async refrescarPuntos() {
    return this.refrescarPerfil();
  }

  async obtenerRol(): Promise<'CLIENTE' | 'EMPLEADO' | 'ADMIN' | null> {
    await this.inicializacionPromise;
    if (this.rol()) return this.rol();
    await this.refrescarPerfil();
    return this.rol();
  }
  
  // Registrar un nuevo usuario con todos los atributos de dominio obligatorios
  async registrarse(datos: RegistroUsuarioDTO) {
    const { data, error } = await this.supabaseService.auth.signUp({
      email: datos.email,
      password: datos.password,
      options: {
        data: {
          nombre: datos.nombre,
          apellido: datos.apellido,
          nombre_completo: `${datos.nombre} ${datos.apellido}`.trim(),
          fecha_nacimiento: datos.fechaNacimiento,
          tipo_sangre: datos.tipoSangre,
          color_ojos: datos.colorOjos,
          dias_vacaciones: datos.diasVacaciones
        }
      }
    });

    if (error) {
      throw error;
    }

    // Persistir de inmediato en la tabla publica usuarios
    if (data.user?.id) {
      await this.supabaseService.from('usuarios').upsert({
        id: data.user.id,
        email: datos.email,
        nombre: datos.nombre,
        apellido: datos.apellido,
        fecha_nacimiento: datos.fechaNacimiento,
        tipo_sangre: datos.tipoSangre,
        color_ojos: datos.colorOjos,
        dias_vacaciones: datos.diasVacaciones,
        rol: 'CLIENTE',
        puntos_fidelidad: 0,
        saldo_credito: 0
      });
    }

    return data;
  }

  // Iniciar sesión con Email y Contraseña
  async iniciarSesion(email: string, password: string) {
    const { data, error } = await this.supabaseService.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      throw error;
    }
    if (data.user) {
      this._usuario.set(data.user);
      await this.refrescarPerfil();
    }
    sessionStorage.removeItem('cineflow_ultima_orden');
    return data;
  }

  // Iniciar sesión o registrarse con proveedor OAuth (Google o GitHub)
  async iniciarSesionConOAuth(proveedor: 'google' | 'github') {
    const { data, error } = await this.supabaseService.auth.signInWithOAuth({
      provider: proveedor,
      options: {
        redirectTo: window.location.origin
      }
    });

    if (error) {
      throw error;
    }
    sessionStorage.removeItem('cineflow_ultima_orden');
    return data;
  }

  // Cerrar la sesión
  async cerrarSesion() {
    const { error } = await this.supabaseService.auth.signOut();
    if (error) {
      throw error;
    }
    this._usuario.set(null);
    sessionStorage.removeItem('cineflow_ultima_orden');
    this.router.navigate(['/']);
  }
}