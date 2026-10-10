import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth';

// Componente de autenticacion (Login y Registro).
// Soporta autenticacion por credenciales (email y clave), proveedores federados OAuth (Google y GitHub)
// y captura los campos de dominio obligatorios para nuevos usuarios (tipo de sangre, color de ojos, fecha de nacimiento, dias de vacaciones).
@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './login.html',
  styleUrl: './login.css'
})
export class Login {
  private authService = inject(AuthService);
  private router = inject(Router);

  // Modo de visualizacion: 'login' o 'registro'
  modo = signal<'login' | 'registro'>('login');

  // Campos vinculados al formulario con [(ngModel)]
  email = '';
  password = '';
  nombre = '';
  apellido = '';
  fechaNacimiento = '';
  tipoSangre = 'O+';
  colorOjos = 'Marron';
  diasVacaciones = 14;

  // Opciones predefinidas para selects del formulario
  readonly tiposSangre = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
  readonly coloresOjos = ['Marron', 'Verde', 'Azul', 'Miel', 'Negro', 'Gris'];

  // Estados visuales reactivos con Signals
  cargando = signal<boolean>(false);
  errorMensaje = signal<string | null>(null);
  exitoMensaje = signal<string | null>(null);
  mostrarPassword = signal<boolean>(false);

  // Alterna entre iniciar sesion y registrarse
  cambiarModo(nuevoModo: 'login' | 'registro') {
    this.modo.set(nuevoModo);
    this.errorMensaje.set(null);
    this.exitoMensaje.set(null);
    this.mostrarPassword.set(false);
  }

  // Alterna la visualizacion de la contrasena
  toggleMostrarPassword() {
    this.mostrarPassword.update(visible => !visible);
  }

  // Carga rapida de credenciales para evaluacion
  cargarCredencialesDemo(tipo: 'CLIENTE' | 'EMPLEADO' | 'ADMIN') {
    this.modo.set('login');
    this.errorMensaje.set(null);
    this.exitoMensaje.set(null);
    if (tipo === 'CLIENTE') {
      this.email = 'ricardocliente@gmail.com';
      this.password = 'ricardo123';
    } else if (tipo === 'EMPLEADO') {
      this.email = 'ezequielempleado@gmail.com';
      this.password = 'Password123!';
    } else if (tipo === 'ADMIN') {
      this.email = 'ezequieladmin@gmail.com';
      this.password = 'Password123!';
    }
  }

  // Iniciar sesion con proveedores OAuth (Google o GitHub)
  async loginConOAuth(proveedor: 'google' | 'github') {
    this.errorMensaje.set(null);
    this.exitoMensaje.set(null);
    this.cargando.set(true);

    try {
      await this.authService.iniciarSesionConOAuth(proveedor);
    } catch (err: any) {
      this.errorMensaje.set(err.message || `Error al conectar con ${proveedor}.`);
      this.cargando.set(false);
    }
  }

  // Procesa el envio del formulario de login o registro
  async onSubmit() {
    this.errorMensaje.set(null);
    this.exitoMensaje.set(null);

    if (!this.email || !this.password) {
      this.errorMensaje.set('Por favor completa tu correo y contrasena.');
      return;
    }

    if (this.modo() === 'registro') {
      if (!this.nombre.trim() || !this.apellido.trim()) {
        this.errorMensaje.set('Por favor ingresa tu nombre y apellido.');
        return;
      }
      if (!this.fechaNacimiento) {
        this.errorMensaje.set('Por favor selecciona tu fecha de nacimiento.');
        return;
      }
      if (this.password.length < 6) {
        this.errorMensaje.set('La contrasena debe tener al menos 6 caracteres.');
        return;
      }
      if (this.diasVacaciones === null || this.diasVacaciones === undefined || this.diasVacaciones < 0) {
        this.errorMensaje.set('Ingresa una cantidad valida de dias de vacaciones.');
        return;
      }
    }

    this.cargando.set(true);

    try {
      if (this.modo() === 'login') {
        await this.authService.iniciarSesion(this.email, this.password);
        const rol = await this.authService.obtenerRol();
        if (rol === 'EMPLEADO') {
          this.router.navigate(['/perfil']);
        } else if (rol === 'ADMIN') {
          this.router.navigate(['/admin']);
        } else {
          this.router.navigate(['/']);
        }
      } else {
        await this.authService.registrarse({
          email: this.email.trim(),
          password: this.password,
          nombre: this.nombre.trim(),
          apellido: this.apellido.trim(),
          fechaNacimiento: this.fechaNacimiento,
          tipoSangre: this.tipoSangre,
          colorOjos: this.colorOjos,
          diasVacaciones: Number(this.diasVacaciones) || 14
        });
        this.exitoMensaje.set('Cuenta creada con exito. Ya podes iniciar sesion.');
        this.modo.set('login');
        this.password = '';
      }
    } catch (err: any) {
      if (err.message?.includes('Invalid login credentials')) {
        this.errorMensaje.set('Correo o contrasena incorrectos.');
      } else if (err.message?.includes('User already registered')) {
        this.errorMensaje.set('Ya existe una cuenta registrada con este correo.');
      } else if (err.message?.includes('Email not confirmed')) {
        this.errorMensaje.set('El correo aun no fue confirmado en Supabase.');
      } else {
        this.errorMensaje.set(err.message || 'Ocurrio un error inesperado.');
      }
    } finally {
      this.cargando.set(false);
    }
  }
}