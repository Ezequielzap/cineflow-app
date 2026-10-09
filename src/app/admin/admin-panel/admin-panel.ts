import { Component, OnInit, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AdminService, PeliculaAdmin, FuncionAdmin, ProductoCandyAdmin, CuponAdmin } from '../../core/services/admin.service';
import { AuthService } from '../../core/services/auth';
import { SupabaseService } from '../../core/services/supabase';

export interface PerfilAdminData {
  id: string;
  nombre: string;
  apellido?: string;
  email: string;
  rol: string;
  fecha_nacimiento?: string;
  tipo_sangre?: string;
  color_ojos?: string;
  dias_vacaciones?: number;
}

@Component({
  selector: 'app-admin-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePipe, DecimalPipe],
  templateUrl: './admin-panel.html',
  styleUrl: './admin-panel.css'
})
export class AdminPanel implements OnInit, OnDestroy {
  readonly adminService = inject(AdminService);
  readonly authService = inject(AuthService);
  private readonly supabase = inject(SupabaseService);

  // Tab activo del panel: Metricas y Auditoria primero por defecto
  tabActivo = signal<'METRICAS' | 'PELICULAS' | 'FUNCIONES' | 'CANDY' | 'CUPONES' | 'DATOS'>('METRICAS');

  // Modales
  modalPeliculaAbierto = signal<boolean>(false);
  modalFuncionAbierto = signal<boolean>(false);
  modalCandyAbierto = signal<boolean>(false);
  modalCuponAbierto = signal<boolean>(false);

  // Formulario Película
  formPeliculaId = signal<string | null>(null);
  formTitulo = signal<string>('');
  formSinopsis = signal<string>('');
  formDuracion = signal<number>(120);
  formImagenUrl = signal<string>('');
  formGeneros = signal<string>('');
  formClasificacion = signal<string>('ATP');
  formFormato = signal<string>('2D');
  formIdioma = signal<string>('CASTELLANO');
  formFechaEstreno = signal<string>('');
  formEnPreventa = signal<boolean>(false);
  formPrecioPreventa = signal<number | null>(null);

  // Formulario Función
  formFuncionPeliculaId = signal<string>('');
  formFuncionSalaId = signal<string>('');
  formFuncionFechaHora = signal<string>('');
  formFuncionFormato = signal<string>('2D');
  formFuncionIdioma = signal<string>('CASTELLANO');
  formFuncionPrecio = signal<number>(5000);

  // Formulario Candy
  formCandyId = signal<string | null>(null);
  formCandyNombre = signal<string>('');
  formCandyDescripcion = signal<string>('');
  formCandyCategoria = signal<'COMBOS' | 'POCHOCLOS' | 'BEBIDAS'>('COMBOS');
  formCandyPrecio = signal<number>(4500);
  formCandyPuntos = signal<number>(4500);
  formCandyImagenUrl = signal<string>('');

  // Formulario Cupón
  formCuponCodigo = signal<string>('');
  formCuponDescuento = signal<number>(20);

  // Gestión de Datos Personales del Administrador
  perfilAdmin = signal<PerfilAdminData | null>(null);
  editNombre = signal<string>('');
  editApellido = signal<string>('');
  editFechaNacimiento = signal<string>('');
  editTipoSangre = signal<string>('');
  editColorOjos = signal<string>('');
  editDiasVacaciones = signal<number>(14);

  guardandoDatos = signal<boolean>(false);
  mensajeDatosExito = signal<string | null>(null);
  mensajeDatosError = signal<string | null>(null);

  // Mensajes feedback
  feedbackExito = signal<string | null>(null);
  feedbackError = signal<string | null>(null);
  modalError = signal<string | null>(null);

  // Helper para formatear arrays o strings de forma segura en las tablas
  formatearArray(val: any): string {
    if (!val) return '';
    if (Array.isArray(val)) return val.join(' • ');
    return String(val);
  }

  // Auto-formateo de fecha de nacimiento admin (DD/MM/AAAA)
  formatearFechaNacimientoAdmin(event: Event): void {
    const input = event.target as HTMLInputElement;
    let val = input.value.replace(/\D/g, '');
    if (val.length > 8) val = val.substring(0, 8);

    if (val.length >= 5) {
      val = val.substring(0, 2) + '/' + val.substring(2, 4) + '/' + val.substring(4);
    } else if (val.length >= 3) {
      val = val.substring(0, 2) + '/' + val.substring(2);
    }

    input.value = val;
    this.editFechaNacimiento.set(val);
  }

  // Auto-formateo de fecha de estreno película (DD/MM/AAAA)
  formatearFechaEstreno(event: Event): void {
    const input = event.target as HTMLInputElement;
    let val = input.value.replace(/\D/g, '');
    if (val.length > 8) val = val.substring(0, 8);

    if (val.length >= 5) {
      val = val.substring(0, 2) + '/' + val.substring(2, 4) + '/' + val.substring(4);
    } else if (val.length >= 3) {
      val = val.substring(0, 2) + '/' + val.substring(2);
    }

    input.value = val;
    this.formFechaEstreno.set(val);
  }

  private isoToDdmmyyyy(iso?: string | null): string {
    if (!iso) return '';
    const clean = String(iso).split('T')[0];
    const parts = clean.split('-');
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return String(iso);
  }

  private ddmmyyyyToIso(ddmmyyyy?: string | null): string | null {
    if (!ddmmyyyy) return null;
    const parts = ddmmyyyy.trim().split('/');
    if (parts.length === 3 && parts[0].length === 2 && parts[1].length === 2 && parts[2].length === 4) {
      const d = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      const y = parseInt(parts[2], 10);
      if (d >= 1 && d <= 31 && m >= 1 && m <= 12 && y >= 1900 && y <= new Date().getFullYear() + 10) {
        return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
      }
    }
    if (ddmmyyyy.includes('-')) return ddmmyyyy;
    return null;
  }

  private focusListener = () => {
    this.cargarDatosGenerales();
    if (this.tabActivo() === 'METRICAS') {
      this.adminService.cargarMetricas();
      this.adminService.cargarLogsAuditoria();
    }
  };

  async ngOnInit(): Promise<void> {
    await Promise.all([
      this.cargarDatosGenerales(),
      this.adminService.cargarMetricas(),
      this.adminService.cargarLogsAuditoria(),
      this.cargarDatosPerfilAdmin()
    ]);
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', this.focusListener);
    }
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', this.focusListener);
    }
  }

  setTab(tab: 'METRICAS' | 'PELICULAS' | 'FUNCIONES' | 'CANDY' | 'CUPONES' | 'DATOS'): void {
    this.tabActivo.set(tab);
    this.feedbackExito.set(null);
    this.feedbackError.set(null);
    this.mensajeDatosExito.set(null);
    this.mensajeDatosError.set(null);

    if (tab === 'METRICAS') {
      this.adminService.cargarMetricas();
      this.adminService.cargarLogsAuditoria();
    } else if (tab === 'PELICULAS') {
      this.adminService.cargarPeliculas();
    } else if (tab === 'FUNCIONES') {
      this.adminService.cargarSalas();
      this.adminService.cargarFunciones();
    } else if (tab === 'CANDY') {
      this.adminService.cargarProductosCandy();
    } else if (tab === 'CUPONES') {
      this.adminService.cargarCupones();
    } else if (tab === 'DATOS') {
      this.cargarDatosPerfilAdmin();
    }
  }

  async cargarDatosGenerales(): Promise<void> {
    await Promise.all([
      this.adminService.cargarPeliculas(),
      this.adminService.cargarSalas(),
      this.adminService.cargarFunciones(),
      this.adminService.cargarProductosCandy(),
      this.adminService.cargarCupones()
    ]);
  }

  async cargarDatosPerfilAdmin(): Promise<void> {
    const user = await this.authService.obtenerUsuario();
    if (!user) return;

    try {
      const { data: usuarioData } = await this.supabase
        .from('usuarios')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();

      if (usuarioData) {
        this.perfilAdmin.set({
          id: usuarioData.id,
          nombre: usuarioData.nombre || user.user_metadata?.['nombre_completo'] || 'Administrador',
          apellido: usuarioData.apellido || '',
          email: usuarioData.email || user.email || '',
          rol: usuarioData.rol || 'ADMIN',
          fecha_nacimiento: usuarioData.fecha_nacimiento || null,
          tipo_sangre: usuarioData.tipo_sangre || null,
          color_ojos: usuarioData.color_ojos || null,
          dias_vacaciones: usuarioData.dias_vacaciones ?? 14
        });

        this.editNombre.set(usuarioData.nombre || user.user_metadata?.['nombre'] || '');
        this.editApellido.set(usuarioData.apellido || user.user_metadata?.['apellido'] || '');
        const fnRaw = usuarioData.fecha_nacimiento || user.user_metadata?.['fecha_nacimiento'] || '';
        this.editFechaNacimiento.set(this.isoToDdmmyyyy(fnRaw));
        this.editTipoSangre.set(usuarioData.tipo_sangre || user.user_metadata?.['tipo_sangre'] || '');
        this.editColorOjos.set(usuarioData.color_ojos || user.user_metadata?.['color_ojos'] || '');
        this.editDiasVacaciones.set(usuarioData.dias_vacaciones ?? user.user_metadata?.['dias_vacaciones'] ?? 14);
      }
    } catch (err) {
      console.error('Error al cargar perfil de administrador:', err);
    }
  }

  async guardarDatosPersonales(): Promise<void> {
    const user = await this.authService.obtenerUsuario();
    if (!user || this.guardandoDatos()) return;

    if (!this.editNombre().trim()) {
      this.mensajeDatosError.set('El nombre es un campo obligatorio.');
      return;
    }

    const fnInput = this.editFechaNacimiento().trim();
    let fnIso: string | null = null;
    if (fnInput) {
      fnIso = this.ddmmyyyyToIso(fnInput);
      if (!fnIso) {
        this.mensajeDatosError.set('Ingresá una fecha de nacimiento válida en formato DD/MM/AAAA.');
        return;
      }
    }

    this.guardandoDatos.set(true);
    this.mensajeDatosExito.set(null);
    this.mensajeDatosError.set(null);

    const nom = this.editNombre().trim();
    const ape = this.editApellido().trim();
    const ts = this.editTipoSangre() || null;
    const co = this.editColorOjos() || null;
    const dv = Number(this.editDiasVacaciones()) || 14;

    try {
      const { error: errDb } = await this.supabase
        .from('usuarios')
        .update({
          nombre: nom,
          apellido: ape,
          fecha_nacimiento: fnIso,
          tipo_sangre: ts,
          color_ojos: co,
          dias_vacaciones: dv
        })
        .eq('id', user.id);

      if (errDb) {
        throw new Error('Error en base de datos: ' + errDb.message);
      }

      await this.supabase.auth.updateUser({
        data: {
          nombre: nom,
          apellido: ape,
          nombre_completo: `${nom} ${ape}`.trim(),
          fecha_nacimiento: fnIso,
          tipo_sangre: ts,
          color_ojos: co,
          dias_vacaciones: dv
        }
      });

      this.perfilAdmin.update(p => p ? {
        ...p,
        nombre: nom,
        apellido: ape,
        fecha_nacimiento: fnIso ?? undefined,
        tipo_sangre: ts ?? undefined,
        color_ojos: co ?? undefined,
        dias_vacaciones: dv
      } : null);

      this.mensajeDatosExito.set('Tus datos personales fueron actualizados correctamente.');
    } catch (err: any) {
      console.error('Error al guardar datos:', err);
      this.mensajeDatosError.set(err?.message || 'Ocurrió un error al guardar los cambios.');
    } finally {
      this.guardandoDatos.set(false);
    }
  }

  // ================= ACCIONES PELÍCULAS =================
  abrirModalNuevaPelicula(): void {
    this.modalError.set(null);
    this.formPeliculaId.set(null);
    this.formTitulo.set('');
    this.formSinopsis.set('');
    this.formDuracion.set(null as any);
    this.formImagenUrl.set('');
    this.formGeneros.set('');
    this.formClasificacion.set('ATP');
    this.formFormato.set('2D');
    this.formIdioma.set('CASTELLANO');
    this.formFechaEstreno.set('');
    this.formEnPreventa.set(false);
    this.formPrecioPreventa.set(null);
    this.modalPeliculaAbierto.set(true);
  }

  abrirModalEditarPelicula(p: PeliculaAdmin): void {
    this.modalError.set(null);
    this.formPeliculaId.set(p.id);
    this.formTitulo.set(p.titulo);
    this.formSinopsis.set(p.sinopsis || '');
    this.formDuracion.set(p.duracion_minutos || 120);
    this.formImagenUrl.set(p.imagen_url || '');
    this.formGeneros.set(Array.isArray(p.generos) ? p.generos.join(', ') : (p.generos || ''));
    this.formClasificacion.set(p.clasificacion || 'ATP');
    const formatoStr = Array.isArray(p.formato) ? (p.formato[0] || '2D') : (p.formato || '2D');
    this.formFormato.set(formatoStr);
    const idiomaStr = Array.isArray(p.idioma) ? (p.idioma[0] || 'CASTELLANO') : (p.idioma || 'CASTELLANO');
    this.formIdioma.set(String(idiomaStr).toUpperCase());
    this.formFechaEstreno.set(this.isoToDdmmyyyy(p.fecha_estreno));
    this.formEnPreventa.set(Boolean(p.en_preventa));
    this.formPrecioPreventa.set(p.precio_preventa || 5500);
    this.modalPeliculaAbierto.set(true);
  }

  async guardarPelicula(): Promise<void> {
    if (!this.formTitulo().trim()) {
      this.modalError.set('El título de la película es obligatorio.');
      return;
    }

    const generosArray = this.formGeneros()
      ? this.formGeneros().split(',').map(g => g.trim()).filter(Boolean)
      : [];
    const formatoVal = this.formFormato() || '2D';
    const idiomaVal = (this.formIdioma() || 'CASTELLANO').toUpperCase();
    const fechaEstrenoIso = this.ddmmyyyyToIso(this.formFechaEstreno()) || new Date().toISOString().split('T')[0];

    const payload: any = {
      titulo: this.formTitulo().trim(),
      sinopsis: this.formSinopsis().trim(),
      duracion_minutos: Number(this.formDuracion()) || 120,
      imagen_url: this.formImagenUrl().trim() || 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=500',
      generos: generosArray,
      clasificacion: this.formClasificacion(),
      formato: formatoVal,
      idioma: idiomaVal,
      fecha_estreno: fechaEstrenoIso,
      en_preventa: this.formEnPreventa(),
      precio_preventa: this.formEnPreventa() ? Number(this.formPrecioPreventa()) : null,
      activa: true
    };

    if (this.formPeliculaId()) {
      payload.id = this.formPeliculaId()!;
    }

    const exito = await this.adminService.guardarPelicula(payload);
    if (exito) {
      this.feedbackExito.set(this.formPeliculaId() ? 'Película actualizada con éxito.' : 'Nueva película creada con éxito.');
      this.modalPeliculaAbierto.set(false);
      this.modalError.set(null);
    } else {
      this.modalError.set(this.adminService.error() || 'Error al guardar la película.');
    }
  }

  async togglePelicula(p: PeliculaAdmin): Promise<void> {
    const nuevo = !p.activa;
    await this.adminService.toggleActivaPelicula(p.id, nuevo);
    this.feedbackExito.set(`Película "${p.titulo}" ahora está ${nuevo ? 'ACTIVA' : 'INACTIVA'}.`);
  }

  // ================= ACCIONES FUNCIONES =================
  abrirModalNuevaFuncion(): void {
    this.modalError.set(null);
    const primeraPeli = this.adminService.peliculas()[0]?.id || '';
    const primeraSala = this.adminService.salas()[0]?.id || '';

    // Fecha por defecto: hoy a las 18:00
    const now = new Date();
    now.setHours(18, 0, 0, 0);
    const localIso = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

    this.formFuncionPeliculaId.set(primeraPeli);
    this.formFuncionSalaId.set(primeraSala);
    this.formFuncionFechaHora.set(localIso);
    this.formFuncionFormato.set('2D');
    this.formFuncionIdioma.set('CASTELLANO');
    this.formFuncionPrecio.set(5000);
    this.modalFuncionAbierto.set(true);
  }

  async guardarFuncion(): Promise<void> {
    if (!this.formFuncionPeliculaId() || !this.formFuncionSalaId() || !this.formFuncionFechaHora()) {
      this.modalError.set('Por favor seleccioná película, sala y horario de inicio.');
      return;
    }

    const peli = this.adminService.peliculas().find(p => p.id === this.formFuncionPeliculaId());
    const duracionMin = peli?.duracion_minutos && peli.duracion_minutos > 0 ? peli.duracion_minutos : 120;
    const inicioDate = new Date(this.formFuncionFechaHora());
    const finDate = new Date(inicioDate.getTime() + duracionMin * 60000);

    const exito = await this.adminService.crearFuncion({
      pelicula_id: this.formFuncionPeliculaId(),
      sala_id: this.formFuncionSalaId(),
      fecha_hora_inicio: inicioDate.toISOString(),
      fecha_hora_fin: finDate.toISOString(),
      formato: this.formFuncionFormato(),
      idioma: (this.formFuncionIdioma() || 'CASTELLANO').toUpperCase(),
      precio_base: Number(this.formFuncionPrecio())
    });

    if (exito) {
      this.feedbackExito.set('Nueva función creada exitosamente.');
      this.modalFuncionAbierto.set(false);
      this.modalError.set(null);
    } else {
      this.modalError.set(this.adminService.error() || 'Error al crear la función.');
    }
  }

  async eliminarFuncion(f: FuncionAdmin): Promise<void> {
    if (!confirm(`¿Eliminar la función de "${f.pelicula_titulo}" en ${f.sala_nombre}?`)) return;
    const ok = await this.adminService.eliminarFuncion(f.id);
    if (ok) {
      this.feedbackExito.set('Función eliminada correctamente.');
    } else {
      this.feedbackError.set('No se pudo eliminar la función. Puede tener butacas u órdenes asociadas.');
    }
  }

  // ================= ACCIONES CANDY =================
  abrirModalNuevoCandy(): void {
    this.modalError.set(null);
    this.formCandyId.set(null);
    this.formCandyNombre.set('');
    this.formCandyDescripcion.set('');
    this.formCandyCategoria.set('COMBOS');
    this.formCandyPrecio.set(4500);
    this.formCandyPuntos.set(4500);
    this.formCandyImagenUrl.set('');
    this.modalCandyAbierto.set(true);
  }

  abrirModalEditarCandy(c: ProductoCandyAdmin): void {
    this.modalError.set(null);
    this.formCandyId.set(c.id);
    this.formCandyNombre.set(c.nombre);
    this.formCandyDescripcion.set(c.descripcion || '');
    this.formCandyCategoria.set(c.categoria);
    this.formCandyPrecio.set(c.precio);
    this.formCandyPuntos.set(c.costo_puntos || c.precio);
    this.formCandyImagenUrl.set(c.imagen_url || '');
    this.modalCandyAbierto.set(true);
  }

  async guardarCandy(): Promise<void> {
    if (!this.formCandyNombre().trim()) {
      this.modalError.set('El nombre del producto es obligatorio.');
      return;
    }

    const payload: any = {
      nombre: this.formCandyNombre().trim(),
      descripcion: this.formCandyDescripcion().trim(),
      categoria: this.formCandyCategoria(),
      precio: Number(this.formCandyPrecio()),
      costo_puntos: Number(this.formCandyPuntos()),
      imagen_url: this.formCandyImagenUrl().trim() || 'https://images.unsplash.com/photo-1572177812156-58036aae439c?w=500',
      activo: true
    };

    if (this.formCandyId()) {
      payload.id = this.formCandyId()!;
    }

    const ok = await this.adminService.guardarProductoCandy(payload);
    if (ok) {
      this.feedbackExito.set(this.formCandyId() ? 'Producto de confitería actualizado.' : 'Producto agregado al Candy Bar.');
      this.modalCandyAbierto.set(false);
      this.modalError.set(null);
    } else {
      this.modalError.set(this.adminService.error() || 'Error guardando producto.');
    }
  }

  async toggleCandy(c: ProductoCandyAdmin): Promise<void> {
    const nuevo = !c.activo;
    await this.adminService.toggleActivoCandy(c.id, nuevo);
    this.feedbackExito.set(`Producto "${c.nombre}" ahora está ${nuevo ? 'ACTIVO' : 'PAUSADO'}.`);
  }

  // ================= ACCIONES CUPONES =================
  abrirModalNuevoCupon(): void {
    this.modalError.set(null);
    this.formCuponCodigo.set('');
    this.formCuponDescuento.set(20);
    this.modalCuponAbierto.set(true);
  }

  async guardarCupon(): Promise<void> {
    if (!this.formCuponCodigo().trim()) {
      this.modalError.set('Ingresá el código del cupón.');
      return;
    }

    const ok = await this.adminService.crearCupon({
      codigo: this.formCuponCodigo(),
      porcentaje_descuento: this.formCuponDescuento(),
      tipo: 'GENERAL'
    });

    if (ok) {
      this.feedbackExito.set(`Cupón ${this.formCuponCodigo().toUpperCase()} creado exitosamente.`);
      this.modalCuponAbierto.set(false);
      this.modalError.set(null);
    } else {
      this.modalError.set(this.adminService.error() || 'Error creando el cupón.');
    }
  }

  async toggleCupon(c: CuponAdmin): Promise<void> {
    const nuevo = !c.activo;
    await this.adminService.toggleActivoCupon(c.id, nuevo);
    this.feedbackExito.set(`Cupón ${c.codigo} ahora está ${nuevo ? 'ACTIVO' : 'PAUSADO'}.`);
  }
}
