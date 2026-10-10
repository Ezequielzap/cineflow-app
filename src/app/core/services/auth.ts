import { Injectable, inject, signal, computed } from '@angular/core';
import { SupabaseService } from './supabase';
import { User } from '@supabase/supabase-js';
import { Router } from '@angular/router';

/**
 * Objeto de transferencia de datos (DTO) para el alta de un nuevo usuario en el sistema.
 * Contiene tanto los datos basicos de credenciales como los atributos personales del perfil.
 */
export interface RegistroUsuarioDTO {
  /** Correo electronico que oficia como identificador unico de login */
  email: string;
  /** Clave de acceso en texto plano para envio seguro por canal HTTPS */
  password: string;
  /** Nombre de pila del usuario */
  nombre: string;
  /** Apellido del usuario */
  apellido: string;
  /** Fecha de nacimiento en formato YYYY-MM-DD (validada contra RN-07 y RN-09) */
  fechaNacimiento: string;
  /** Grupo y factor sanguineo (atributo de dominio) */
  tipoSangre: string;
  /** Color de ojos del usuario */
  colorOjos: string;
  /** Cantidad de dias anuales de vacaciones */
  diasVacaciones: number;
}

/**
 * Servicio central de autenticacion, control de sesiones y gestion de roles de usuario.
 * Utiliza Angular Signals para reactividad inmediata de la sesion en toda la aplicacion.
 * Interactua con Supabase Auth (JWT) y con la tabla relacional `public.usuarios`.
 */
@Injectable({
  providedIn: 'root'
})
export class AuthService {
  /** Inyeccion del cliente de conexion de Supabase */
  private supabaseService = inject(SupabaseService);

  /** Signal interna que mantiene el usuario actualmente autenticado (o null) */
  private _usuario = signal<User | null>(null);

  /** Signal de solo lectura expuesta publicamente para consulta de sesion */
  readonly usuario = this._usuario.asReadonly();

  /** Computed Signal: Indica de forma booleana si existe una sesion activa */
  readonly estaAutenticado = computed(() => this._usuario() !== null);

  /** Inyeccion del enrutador de Angular para redirecciones tras login/logout */
  private router = inject(Router);

  /** Signal reactiva que mantiene el saldo de puntos de fidelizacion del usuario (RN-10) */
  readonly puntosFidelidad = signal<number>(0);

  /** Signal reactiva que mantiene el rol del usuario ('CLIENTE', 'EMPLEADO', 'ADMIN') */
  readonly rol = signal<'CLIENTE' | 'EMPLEADO' | 'ADMIN' | null>(null);

  /** Computed Signal: Determina si el usuario tiene privilegios operativos de personal */
  readonly esEmpleado = computed(() => this.rol() === 'EMPLEADO' || this.rol() === 'ADMIN');

  /** Computed Signal: Determina si el usuario tiene rol exclusivo de Administrador */
  readonly esAdmin = computed(() => this.rol() === 'ADMIN');

  /** Promesa de inicializacion que garantiza la lectura de la sesion antes de ejecutar guards */
  private inicializacionPromise: Promise<void>;

  /**
   * Inicializa el servicio, carga la sesion almacenada y suscribe a eventos en tiempo real.
   */
  constructor() {
    this.inicializacionPromise = this.iniciarSesionActual();
  }

  /**
   * Recupera la sesion persistida en el navegador al momento de iniciar la aplicacion.
   * Si detecta sesion activa, consulta el rol y puntos y aplica redireccion si corresponde.
   */
  private async iniciarSesionActual() {
    try {
      const { data: { session } } = await this.supabaseService.auth.getSession();
      this._usuario.set(session?.user ?? null);
      if (session?.user) {
        await this.refrescarPerfil();
        const currentUrl = this.router.url;
        if (this.rol() === 'EMPLEADO' && (currentUrl === '/' || currentUrl === '' || currentUrl === '/login')) {
          this.router.navigate(['/perfil']);
        } else if (this.rol() === 'ADMIN' && (currentUrl === '/' || currentUrl === '' || currentUrl === '/login')) {
          this.router.navigate(['/admin']);
        }
      }
    } catch (e) {
      console.error('Error al inicializar sesion:', e);
    }

    // Escucha eventos de autenticacion en tiempo real (login, logout, refresco de token)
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

  /**
   * Espera asincronamente a que se complete la verificacion inicial de la sesion.
   * Utilizado por los Route Guards para evitar condiciones de carrera.
   */
  async esperarSesion(): Promise<void> {
    await this.inicializacionPromise;
  }

  /**
   * Obtiene el objeto de usuario una vez que la lectura inicial fue confirmada.
   * @returns El usuario de Supabase o `null`.
   */
  async obtenerUsuario(): Promise<User | null> {
    await this.inicializacionPromise;
    return this._usuario();
  }

  /**
   * Sincroniza el rol y el saldo de puntos de fidelizacion consultando la tabla `public.usuarios`.
   */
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

  /**
   * Metodo alias para refrescar el saldo de puntos de fidelidad en la interfaz.
   */
  async refrescarPuntos() {
    return this.refrescarPerfil();
  }

  /**
   * Devuelve el rol actual del usuario autenticado, resolviendo la inicializacion si fuera necesario.
   * @returns Rol asignado ('CLIENTE', 'EMPLEADO', 'ADMIN') o `null` si es anonimo.
   */
  async obtenerRol(): Promise<'CLIENTE' | 'EMPLEADO' | 'ADMIN' | null> {
    await this.inicializacionPromise;
    if (this.rol()) return this.rol();
    await this.refrescarPerfil();
    return this.rol();
  }

  /**
   * Da de alta un nuevo usuario en Supabase Auth y persiste de inmediato su registro en `public.usuarios`.
   * @param datos Informacion completa del formulario de registro (DTO).
   * @returns Objeto de respuesta de Supabase con los datos del usuario registrado.
   */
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

  /**
   * Inicia sesion mediante credenciales tradicionales (Email y Contrasena).
   * @param email Correo electronico registrado.
   * @param password Clave de acceso.
   * @returns Respuesta de autenticacion con la sesion y token JWT generado.
   */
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

  /**
   * Dispara el flujo de inicio de sesion federado con proveedores OAuth (Google o GitHub).
   * @param proveedor Nombre del proveedor externo admitido ('google' | 'github').
   */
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

  /**
   * Cierra la sesion activa en Supabase, destruye el estado reactivo local y redirige a la raiz.
   */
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