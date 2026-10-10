import { Component, OnInit, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import jsPDF from 'jspdf';
import { AdminService, PeliculaAdmin, FuncionAdmin, ProductoCandyAdmin, CuponAdmin } from '../../core/services/admin.service';
import { AuthService } from '../../core/services/auth';
import { SupabaseService } from '../../core/services/supabase';
import { NotificacionService } from '../../core/services/notificacion.service';

// Datos del perfil administrativo para visualizacion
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

// Panel de Control Ejecutivo y Administracion General (/admin).
// Modulos incluidos:
// - Metricas & Auditoria: Recaudacion, ranking de peliculas y candy, exportacion PDF y Excel CSV.
// - Peliculas: Altas, bajas, modificaciones, preventas con precio bonificado (RN-11).
// - Funciones: Programacion individual y por patron recurrente con buffer de 30 min (RN-05, RN-06).
// - Candy Bar: Catalogo de productos y combos con costo en puntos (RN-10).
// - Cupones: Gestion de beneficios comerciales (primera compra RN-08 y senior RN-09).
// - Mis Datos: Consulta y edicion de datos personales del administrador.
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
  readonly notificacionService = inject(NotificacionService);

  // Tab activo del panel: Metricas y Auditoria primero por defecto
  tabActivo = signal<'METRICAS' | 'PELICULAS' | 'FUNCIONES' | 'CANDY' | 'CUPONES' | 'DATOS'>('METRICAS');

  // Filtro de período y exportación de métricas
  periodoMetricas = signal<'TOTAL' | 'MENSUAL' | 'SEMANAL'>('TOTAL');
  exportandoReporte = signal<boolean>(false);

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

  // Formulario Función (Individual y Patrón Recurrente)
  modoProgramacion = signal<'INDIVIDUAL' | 'PATRON'>('INDIVIDUAL');
  formFuncionPeliculaId = signal<string>('');
  formFuncionSalaId = signal<string>('AUTO');
  formFuncionFechaHora = signal<string>('');
  formFuncionFormato = signal<string>('2D');
  formFuncionIdioma = signal<string>('CASTELLANO');
  formFuncionPrecio = signal<number>(5000);

  // Formulario Patrón Recurrente
  formPatronDias = signal<Set<number>>(new Set([1, 3, 5])); // Lunes(1), Miércoles(3), Viernes(5)
  formPatronFechaDesde = signal<string>('');
  formPatronFechaHasta = signal<string>('');
  formPatronHora = signal<string>('18:00');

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
      ? this.formGeneros().split(',').map(g => g.replace(/[\r\n]+/g, '').trim()).filter(Boolean)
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

    const peliculaAnterior = this.formPeliculaId()
      ? this.adminService.peliculas().find(p => p.id === this.formPeliculaId())
      : null;
    const estabaEnPreventa = peliculaAnterior?.en_preventa ?? false;
    const pasaAPreventa = this.formEnPreventa() && !estabaEnPreventa;

    const exito = await this.adminService.guardarPelicula(payload);
    if (exito) {
      if (pasaAPreventa) {
        await this.notificacionService.emitirNotificacionPreventa(payload.titulo, payload.precio_preventa);
      }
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
    this.modoProgramacion.set('INDIVIDUAL');
    const primeraPeli = this.adminService.peliculas()[0]?.id || '';

    // Fecha por defecto: hoy a las 18:00
    const now = new Date();
    now.setHours(18, 0, 0, 0);
    const localIso = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

    // Fechas por defecto para patrón (próximos 14 días)
    const hoyStr = new Date().toISOString().split('T')[0];
    const enDosSemanas = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

    this.formFuncionPeliculaId.set(primeraPeli);
    this.formFuncionSalaId.set('AUTO'); // 'AUTO' para asignación automática por defecto
    this.formFuncionFechaHora.set(localIso);
    this.formFuncionFormato.set('2D');
    this.formFuncionIdioma.set('CASTELLANO');
    this.formFuncionPrecio.set(5000);

    this.formPatronDias.set(new Set([1, 3, 5]));
    this.formPatronFechaDesde.set(hoyStr);
    this.formPatronFechaHasta.set(enDosSemanas);
    this.formPatronHora.set('18:00');

    this.modalFuncionAbierto.set(true);
  }

  toggleDiaPatron(diaNum: number): void {
    const s = new Set(this.formPatronDias());
    if (s.has(diaNum)) {
      if (s.size > 1) s.delete(diaNum);
    } else {
      s.add(diaNum);
    }
    this.formPatronDias.set(s);
  }

  seleccionarPresetDias(tipo: 'TODOS' | 'LUN_VIE' | 'FIN_SEMANA'): void {
    if (tipo === 'TODOS') {
      this.formPatronDias.set(new Set([0, 1, 2, 3, 4, 5, 6]));
    } else if (tipo === 'LUN_VIE') {
      this.formPatronDias.set(new Set([1, 2, 3, 4, 5]));
    } else if (tipo === 'FIN_SEMANA') {
      this.formPatronDias.set(new Set([5, 6, 0]));
    }
  }

  async guardarFuncion(): Promise<void> {
    if (!this.formFuncionPeliculaId()) {
      this.modalError.set('Por favor seleccioná una película.');
      return;
    }

    const peli = this.adminService.peliculas().find(p => p.id === this.formFuncionPeliculaId());
    const duracionMin = peli?.duracion_minutos && peli.duracion_minutos > 0 ? peli.duracion_minutos : 120;

    if (this.modoProgramacion() === 'INDIVIDUAL') {
      if (!this.formFuncionFechaHora()) {
        this.modalError.set('Por favor indicá el horario de inicio.');
        return;
      }

      const inicioDate = new Date(this.formFuncionFechaHora());
      const finDate = new Date(inicioDate.getTime() + duracionMin * 60000);

      const exito = await this.adminService.crearFuncion({
        pelicula_id: this.formFuncionPeliculaId(),
        sala_id: this.formFuncionSalaId() || 'AUTO',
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
    } else {
      // Modo Patrón Recurrente
      if (!this.formPatronFechaDesde() || !this.formPatronFechaHasta() || !this.formPatronHora()) {
        this.modalError.set('Por favor completá el rango de fechas y la hora del patrón.');
        return;
      }

      if (this.formPatronDias().size === 0) {
        this.modalError.set('Por favor seleccioná al menos un día de la semana para el patrón.');
        return;
      }

      const resultado = await this.adminService.crearFuncionesPorPatron({
        pelicula_id: this.formFuncionPeliculaId(),
        pelicula_titulo: peli?.titulo || 'Película',
        sala_id: this.formFuncionSalaId() || 'AUTO',
        diasSemana: Array.from(this.formPatronDias()),
        fechaDesde: this.formPatronFechaDesde(),
        fechaHasta: this.formPatronFechaHasta(),
        horaInicio: this.formPatronHora(),
        formato: this.formFuncionFormato(),
        idioma: (this.formFuncionIdioma() || 'CASTELLANO').toUpperCase(),
        precio_base: Number(this.formFuncionPrecio()),
        duracionMinutos: duracionMin
      });

      if (resultado.exito) {
        this.feedbackExito.set(resultado.mensaje);
        this.modalFuncionAbierto.set(false);
        this.modalError.set(null);
      } else {
        this.modalError.set(resultado.mensaje);
      }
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

  // ================= MÉTRICAS, GRÁFICOS Y EXPORTACIONES =================
  cambiarPeriodo(periodo: 'TOTAL' | 'MENSUAL' | 'SEMANAL'): void {
    this.periodoMetricas.set(periodo);
    this.adminService.cargarMetricas(periodo);
  }

  obtenerPorcentajePelicula(monto: number): number {
    const lista = this.adminService.metricas()?.rankingPeliculas || [];
    if (!lista.length) return 0;
    const max = Math.max(...lista.map(p => p.total), 1);
    return Math.min(Math.max(Math.round((monto / max) * 100), 5), 100);
  }

  obtenerPorcentajeCandy(cantidad: number): number {
    const lista = this.adminService.metricas()?.rankingCandy || [];
    if (!lista.length) return 0;
    const max = Math.max(...lista.map(c => c.cantidad), 1);
    return Math.min(Math.max(Math.round((cantidad / max) * 100), 5), 100);
  }

  exportarReportePDF(): void {
    const m = this.adminService.metricas();
    if (!m) return;

    this.exportandoReporte.set(true);
    try {
      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      const pageWidth = 210;
      const margin = 14;
      let y = 18;

      // Header corporativo
      doc.setFillColor(18, 18, 20);
      doc.rect(0, 0, pageWidth, 28, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(20);
      doc.setTextColor(255, 255, 255);
      doc.text('CINE', margin, y);

      doc.setTextColor(229, 9, 20);
      doc.text('FLOW', margin + 20, y);

      doc.setFontSize(9);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(160, 160, 165);
      doc.text('REPORTE OFICIAL DE FACTURACION Y METRICAS', margin, y + 6);

      doc.setFontSize(8);
      doc.text(`Emision: ${new Date().toLocaleString('es-AR')}`, pageWidth - margin - 50, y + 6);

      y = 38;
      const periodoTexto = this.periodoMetricas() === 'TOTAL'
        ? 'Historico Total Acumulado'
        : (this.periodoMetricas() === 'MENSUAL' ? 'Ultimos 30 Dias (Mensual)' : 'Ultimos 7 Dias (Semanal)');

      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(30, 30, 30);
      doc.text(`Periodo evaluado: ${periodoTexto}`, margin, y);
      y += 8;

      // Tarjetas ejecutivas
      doc.setFillColor(245, 245, 247);
      doc.roundedRect(margin, y, 42, 22, 2, 2, 'F');
      doc.roundedRect(margin + 45, y, 42, 22, 2, 2, 'F');
      doc.roundedRect(margin + 90, y, 42, 22, 2, 2, 'F');
      doc.roundedRect(margin + 135, y, 42, 22, 2, 2, 'F');

      doc.setFontSize(7);
      doc.setTextColor(100, 100, 100);
      doc.text('FACTURACION TOTAL', margin + 3, y + 6);
      doc.text('ORDENES PAGADAS', margin + 48, y + 6);
      doc.text('ENTRADAS VENDIDAS', margin + 93, y + 6);
      doc.text('ORDENES CANCELADAS', margin + 138, y + 6);

      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(22, 163, 74);
      doc.text(`$${m.totalRecaudado.toLocaleString('es-AR')}`, margin + 3, y + 15);
      doc.setTextColor(20, 20, 20);
      doc.text(`${m.totalOrdenesPagadas}`, margin + 48, y + 15);
      doc.setTextColor(217, 119, 6);
      doc.text(`${m.totalEntradasVendidas}`, margin + 93, y + 15);
      doc.setTextColor(220, 38, 38);
      doc.text(`${m.totalOrdenesCanceladas}`, margin + 138, y + 15);

      y += 32;

      // Tabla Ranking Películas
      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(20, 20, 20);
      doc.text('1. Ranking de Peliculas por Recaudacion', margin, y);
      y += 6;

      doc.setFillColor(30, 30, 35);
      doc.rect(margin, y, pageWidth - (margin * 2), 7, 'F');
      doc.setFontSize(8);
      doc.setTextColor(255, 255, 255);
      doc.text('#', margin + 2, y + 5);
      doc.text('Pelicula', margin + 12, y + 5);
      doc.text('Tickets Vendidos', margin + 110, y + 5);
      doc.text('Recaudacion Total ($)', margin + 145, y + 5);
      y += 7;

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(30, 30, 30);
      m.rankingPeliculas.slice(0, 10).forEach((p, idx) => {
        doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 248);
        doc.rect(margin, y, pageWidth - (margin * 2), 6, 'F');
        doc.text(`${idx + 1}`, margin + 2, y + 4.5);
        doc.text(p.titulo.slice(0, 48), margin + 12, y + 4.5);
        doc.text(`${p.cantidad}`, margin + 110, y + 4.5);
        doc.text(`$${p.total.toLocaleString('es-AR')}`, margin + 145, y + 4.5);
        y += 6;
      });

      y += 8;

      // Tabla Ranking Candy Bar
      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(20, 20, 20);
      doc.text('2. Ranking de Confiteria y Combos', margin, y);
      y += 6;

      doc.setFillColor(30, 30, 35);
      doc.rect(margin, y, pageWidth - (margin * 2), 7, 'F');
      doc.setFontSize(8);
      doc.setTextColor(255, 255, 255);
      doc.text('#', margin + 2, y + 5);
      doc.text('Producto', margin + 12, y + 5);
      doc.text('Unidades', margin + 110, y + 5);
      doc.text('Total Recaudado ($)', margin + 145, y + 5);
      y += 7;

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(30, 30, 30);
      m.rankingCandy.slice(0, 10).forEach((c, idx) => {
        doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 248);
        doc.rect(margin, y, pageWidth - (margin * 2), 6, 'F');
        doc.text(`${idx + 1}`, margin + 2, y + 4.5);
        doc.text(c.nombre.slice(0, 48), margin + 12, y + 4.5);
        doc.text(`${c.cantidad}`, margin + 110, y + 4.5);
        doc.text(`$${c.total.toLocaleString('es-AR')}`, margin + 145, y + 4.5);
        y += 6;
      });

      // Footer
      doc.setFontSize(7);
      doc.setTextColor(140, 140, 140);
      doc.text('CineFlow Admin - Reporte de Gestion y Operacion - Programacion IV UTN FRA', margin, 285);

      const nombreArchivo = `reporte_cineflow_${this.periodoMetricas().toLowerCase()}_${new Date().toISOString().slice(0, 10)}.pdf`;
      doc.save(nombreArchivo);
      this.feedbackExito.set(`Reporte PDF "${nombreArchivo}" generado correctamente.`);
    } catch (e: any) {
      this.feedbackError.set('Error al exportar reporte PDF.');
    } finally {
      this.exportandoReporte.set(false);
    }
  }

  exportarReporteExcel(): void {
    const m = this.adminService.metricas();
    if (!m) return;

    try {
      const bom = '\uFEFF';
      let csv = bom;
      const periodoTexto = this.periodoMetricas() === 'TOTAL'
        ? 'Historico Total Acumulado'
        : (this.periodoMetricas() === 'MENSUAL' ? 'Ultimos 30 Dias (Mensual)' : 'Ultimos 7 Dias (Semanal)');

      csv += 'CINEFLOW - REPORTE GERENCIAL DE VENTAS Y FACTURACION\r\n';
      csv += `Fecha de Emision;${new Date().toLocaleString('es-AR')}\r\n`;
      csv += `Periodo;${periodoTexto}\r\n\r\n`;

      csv += '1. RESUMEN EJECUTIVO\r\n';
      csv += 'Metrica;Valor\r\n';
      csv += `Facturacion Total Cobrada;$${m.totalRecaudado}\r\n`;
      csv += `Ordenes Pagadas;${m.totalOrdenesPagadas}\r\n`;
      csv += `Entradas a Sala Vendidas;${m.totalEntradasVendidas}\r\n`;
      csv += `Ordenes Canceladas (Reintegradas);${m.totalOrdenesCanceladas}\r\n\r\n`;

      csv += '2. RANKING DE PELICULAS POR RECAUDACION\r\n';
      csv += 'Puesto;Pelicula;Tickets Vendidos;Total Recaudado ($)\r\n';
      m.rankingPeliculas.forEach((p, idx) => {
        csv += `${idx + 1};"${p.titulo.replace(/"/g, '""')}";${p.cantidad};${p.total}\r\n`;
      });
      csv += '\r\n';

      csv += '3. RANKING DE CONFITERIA Y COMBOS\r\n';
      csv += 'Puesto;Producto;Unidades Vendidas;Total Recaudado ($)\r\n';
      m.rankingCandy.forEach((c, idx) => {
        csv += `${idx + 1};"${c.nombre.replace(/"/g, '""')}";${c.cantidad};${c.total}\r\n`;
      });

      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const nombreArchivo = `reporte_cineflow_${this.periodoMetricas().toLowerCase()}_${new Date().toISOString().slice(0, 10)}.csv`;
      link.setAttribute('download', nombreArchivo);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      this.feedbackExito.set(`Reporte Excel CSV "${nombreArchivo}" exportado correctamente.`);
    } catch {
      this.feedbackError.set('Error al exportar reporte Excel.');
    }
  }
}
