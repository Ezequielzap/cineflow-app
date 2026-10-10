import { Component, inject, OnInit, OnDestroy, signal, computed } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DatePipe, DecimalPipe } from '@angular/common';
import { AuthService } from '../../core/services/auth';
import { SupabaseService } from '../../core/services/supabase';
import { FormsModule } from '@angular/forms';
import { CuponService } from '../../core/services/cupon';
import { Cupon } from '../../core/models/cupon.model';
import { TicketPdfService } from '../../core/services/ticket-pdf';
import { ResenaService, Resena } from '../../core/services/resena';
import { TerminalEmpleado } from '../../empleado/terminal-empleado/terminal-empleado';
import QRCode from 'qrcode';

export interface PerfilData {
  id: string;
  nombre: string;
  apellido?: string;
  email: string;
  rol: string;
  saldo_credito: number;
  puntos_fidelidad: number;
  fecha_nacimiento?: string;
  tipo_sangre?: string;
  color_ojos?: string;
  dias_vacaciones?: number;
}

export interface PeliculaHistorial {
  peliculaId?: string;
  peliculaTitulo: string;
  imagenUrl?: string;
  formatoIdioma?: string;
  fechaUltimaFuncion?: string;
  cantidadEntradas: number;
  resena?: Resena | null;
}

export interface ItemCandyOrden {
  nombre: string;
  cantidad: number;
  subtotal: number;
}

export interface OrdenUsuario {
  id: string;
  total: number;
  descuento_aplicado: number;
  credito_usado?: number;
  estado: 'PAGADA' | 'CANCELADA';
  qr_code: string;
  codigo_manual: string;
  entrada_validada: boolean;
  candy_entregado: boolean;
  fecha_compra: string;
  pelicula_titulo: string;
  funcion_horario: string;
  butacas_texto: string;
  imagen_url?: string;
  fecha_hora_inicio?: string;
  sala_nombre?: string;
  puedeCancelar: boolean;
  motivoNoCancelable?: string;
  items_candy?: ItemCandyOrden[];
  candy_items_texto?: string;
  esSoloCandy: boolean;
  canjeadaCompleta: boolean;
}

// Componente del Perfil de Usuario y Panel Operativo.
// Para Clientes:
// - Mis Entradas: Historial de compras, descarga de ticket PDF y modal con codigo QR.
// - Cancelacion de Compras (RN-12): Reintegro en credito virtual hasta 2 horas antes de la funcion.
// - Mis Peliculas: Catalogo visual de cintas vistas con acceso a resenas y calificaciones.
// - Mis Cupones: Visualizacion de cupones activos (primera compra RN-08 y mayores de 50 RN-09).
// - Mis Datos: Edicion de datos personales.
// Para Empleados:
// - Terminal Operativa incrustada para escaneo de codigos QR con camara web (RN-13).
@Component({
  selector: 'app-perfil',
  standalone: true,
  imports: [RouterLink, DatePipe, DecimalPipe, FormsModule, TerminalEmpleado],
  templateUrl: './perfil.html',
  styleUrl: './perfil.css'
})
export class Perfil implements OnInit, OnDestroy {
  readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly supabase = inject(SupabaseService);
  private readonly cuponService = inject(CuponService);
  readonly ticketPdfService = inject(TicketPdfService);
  private readonly resenaService = inject(ResenaService);

  private canalRealtime: any = null;
  private intervaloPoll: any = null;
  private focusHandler = () => {
    if (!this.perfil() || this.perfil()?.rol === 'CLIENTE') {
      this.refrescarOrdenesSilencioso();
    }
  };

  // Estados con Signals
  cargando = signal<boolean>(true);
  perfil = signal<PerfilData | null>(null);
  ordenes = signal<OrdenUsuario[]>([]);
  cupones = signal<Cupon[]>([]);
  cuponCopiado = signal<string | null>(null);
  mensajeExito = signal<string | null>(null);
  mensajeError = signal<string | null>(null);

  // Navegación por Pestañas (estilo Cinemark)
  tabActivo = signal<'ENTRADAS' | 'PELICULAS' | 'CUPONES' | 'DATOS' | 'TERMINAL'>('ENTRADAS');

  // RF-32: Historial Visual Mis Películas
  misPeliculas = signal<PeliculaHistorial[]>([]);
  modalCalificarAbierto = signal<boolean>(false);
  peliculaACalificar = signal<PeliculaHistorial | null>(null);
  estrellasSeleccionadas = signal<number>(5);
  estrellasHover = signal<number>(0);
  comentarioResena = signal<string>('');
  guardandoResena = signal<boolean>(false);
  mensajeResenaExito = signal<string | null>(null);
  mensajeResenaError = signal<string | null>(null);

  // RF-21: Descarga de Ticket PDF
  descargandoTicketPdfId = signal<string | null>(null);

  // Formulario para Ver y Actualizar Datos Personales
  editNombre = signal<string>('');
  editApellido = signal<string>('');
  editFechaNacimiento = signal<string>('');
  editTipoSangre = signal<string>('');
  editColorOjos = signal<string>('');
  editDiasVacaciones = signal<number>(14);

  guardandoDatos = signal<boolean>(false);
  mensajeDatosExito = signal<string | null>(null);
  mensajeDatosError = signal<string | null>(null);

  // Modal QR
  modalQrAbierto = signal<boolean>(false);
  ordenSeleccionadaQr = signal<OrdenUsuario | null>(null);
  qrDataUrl = signal<string>('');
  codigoCopiado = signal<boolean>(false);

  // Modal Cancelación
  modalCancelarAbierto = signal<boolean>(false);
  ordenACancelar = signal<OrdenUsuario | null>(null);
  procesandoCancelacion = signal<boolean>(false);
  modalCancelarError = signal<string | null>(null);

  ngOnInit(): void {
    this.cargarDatosPerfil();
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', this.focusHandler);
      this.intervaloPoll = setInterval(() => {
        if (!this.perfil() || this.perfil()?.rol === 'CLIENTE') {
          this.refrescarOrdenesSilencioso();
        }
      }, 4000);
    }
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', this.focusHandler);
      if (this.intervaloPoll) {
        clearInterval(this.intervaloPoll);
        this.intervaloPoll = null;
      }
    }
    if (this.canalRealtime) {
      this.supabase.removeChannel(this.canalRealtime);
      this.canalRealtime = null;
    }
  }

  async cargarDatosPerfil() {
    this.cargando.set(true);
    this.mensajeError.set(null);

    const user = await this.authService.obtenerUsuario();
    if (!user) {
      this.cargando.set(false);
      return;
    }

    try {
      // 1. Cargar datos extendidos y saldo de la tabla usuarios
      const { data: usuarioData } = await this.supabase
        .from('usuarios')
        .select('*')
        .eq('id', user.id)
        .single();

      if (usuarioData) {
        this.perfil.set({
          id: usuarioData.id,
          nombre: usuarioData.nombre || user.user_metadata?.['nombre_completo'] || 'Cliente CineFlow',
          apellido: usuarioData.apellido || '',
          email: usuarioData.email || user.email || '',
          rol: usuarioData.rol || 'CLIENTE',
          saldo_credito: usuarioData.saldo_credito || 0,
          puntos_fidelidad: usuarioData.puntos_fidelidad || 0,
          fecha_nacimiento: usuarioData.fecha_nacimiento || null,
          tipo_sangre: usuarioData.tipo_sangre || null,
          color_ojos: usuarioData.color_ojos || null,
          dias_vacaciones: usuarioData.dias_vacaciones ?? 14
        });

        // Inicializar formulario editable de datos
        this.editNombre.set(usuarioData.nombre || user.user_metadata?.['nombre'] || '');
        this.editApellido.set(usuarioData.apellido || user.user_metadata?.['apellido'] || '');
        const fnRaw = usuarioData.fecha_nacimiento || user.user_metadata?.['fecha_nacimiento'] || '';
        this.editFechaNacimiento.set(this.isoToDdmmyyyy(fnRaw));
        this.editTipoSangre.set(usuarioData.tipo_sangre || user.user_metadata?.['tipo_sangre'] || '');
        this.editColorOjos.set(usuarioData.color_ojos || user.user_metadata?.['color_ojos'] || '');
        this.editDiasVacaciones.set(usuarioData.dias_vacaciones ?? user.user_metadata?.['dias_vacaciones'] ?? 14);
      }

      const esCliente = !usuarioData?.rol || usuarioData.rol === 'CLIENTE';

      if (esCliente) {
        // 2. Cargar historial de órdenes del usuario vinculadas con items_entrada, función y items_candy
        const { data: ordenesData } = await this.supabase
          .from('ordenes_compra')
          .select('*, items_entrada(id, butaca_id, precio_unitario, funciones(id, fecha_hora_inicio, formato, idioma, sala_id, salas(nombre), peliculas(id, titulo, imagen_url)), butacas(fila, columna, tipo)), items_candy(id, cantidad, subtotal, precio_unitario, productos_candy(nombre))')
          .eq('usuario_id', user.id)
          .order('fecha_compra', { ascending: false });

        if (ordenesData) {
          this.ordenes.set(this.mapearOrdenes(ordenesData));
          await this.actualizarMisPeliculas(ordenesData, user.id);
        }

        // 3. Cargar cupones activos del sistema
        const cuponesDb = await this.cuponService.obtenerCuponesActivos();
        this.cupones.set(cuponesDb);

        // 4. Suscripción en tiempo real a validaciones QR y estado de órdenes
        this.suscribirOrdenesRealtime(user.id);
      } else {
        // Para roles EMPLEADO y ADMIN, aislar completamente de información de cliente
        this.ordenes.set([]);
        this.misPeliculas.set([]);
        this.cupones.set([]);
        if (usuarioData?.rol === 'EMPLEADO') {
          this.tabActivo.set('TERMINAL');
        } else if (usuarioData?.rol === 'ADMIN') {
          this.router.navigate(['/admin']);
          return;
        } else {
          this.tabActivo.set('DATOS');
        }
      }
    } catch (err: any) {
      console.error(err);
      this.mensajeError.set('Error al cargar la información del perfil.');
    } finally {
      this.cargando.set(false);
    }
  }

  // Cálculo de edad del usuario a partir de fecha_nacimiento
  readonly edadUsuario = computed(() => {
    const fn = this.perfil()?.fecha_nacimiento;
    if (!fn) return null;
    const partes = fn.split('-');
    if (partes.length !== 3) return null;
    const anio = parseInt(partes[0], 10);
    const mes = parseInt(partes[1], 10) - 1;
    const dia = parseInt(partes[2], 10);
    const hoy = new Date();
    let edad = hoy.getFullYear() - anio;
    const m = hoy.getMonth() - mes;
    if (m < 0 || (m === 0 && hoy.getDate() < dia)) {
      edad--;
    }
    return edad;
  });

  cuponDisponible(c: Cupon): boolean {
    if (c.tipo === 'PRIMERA_COMPRA') {
      return this.ordenes().filter(o => o.estado === 'PAGADA').length === 0;
    }
    if (c.tipo === 'MAYOR_50') {
      const edad = this.edadUsuario();
      return edad !== null && edad >= 50;
    }
    return true;
  }

  copiarCodigoCupon(codigo: string): void {
    if (navigator?.clipboard) {
      navigator.clipboard.writeText(codigo);
    }
    this.cuponCopiado.set(codigo);
    setTimeout(() => {
      this.cuponCopiado.set(null);
    }, 2500);
  }

  async setTab(tab: 'ENTRADAS' | 'PELICULAS' | 'CUPONES' | 'DATOS' | 'TERMINAL'): Promise<void> {
    this.tabActivo.set(tab);
    this.mensajeDatosExito.set(null);
    this.mensajeDatosError.set(null);
    this.mensajeResenaExito.set(null);
    this.mensajeResenaError.set(null);

    if (tab === 'PELICULAS' || tab === 'ENTRADAS') {
      await this.refrescarOrdenesSilencioso();
    }
  }

  // Auto-formateo de Fecha de Nacimiento en formato DD/MM/AAAA (igual que Checkout)
  formatearFechaNacimiento(event: Event): void {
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
      if (d >= 1 && d <= 31 && m >= 1 && m <= 12 && y >= 1900 && y <= new Date().getFullYear()) {
        return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
      }
    }
    if (ddmmyyyy.includes('-')) return ddmmyyyy;
    return null;
  }

  private mapearOrdenes(ordenesData: any[]): OrdenUsuario[] {
    return ordenesData.map((o: any) => {
      const primerItem = o.items_entrada?.[0];
      const func = primerItem?.funciones;
      const fechaInicio = func?.fecha_hora_inicio;
      const salaNombre = func?.salas?.nombre || 'Sala 1';
      const poster = func?.peliculas?.imagen_url || o.imagen_url;

      const evaluacion = this.evaluarCancelacion(o, fechaInicio);

      const candyItems: ItemCandyOrden[] = (o.items_candy || []).map((ci: any) => ({
        nombre: ci.productos_candy?.nombre || 'Producto Candy',
        cantidad: ci.cantidad,
        subtotal: ci.subtotal
      }));
      const candyTexto = candyItems.length > 0
        ? candyItems.map(c => `${c.cantidad}x ${c.nombre}`).join(', ')
        : '';

      const tieneEntradas = (o.items_entrada && o.items_entrada.length > 0) || 
        (Boolean(o.butacas_texto) && !o.butacas_texto.toLowerCase().includes('confitería') && !o.butacas_texto.toLowerCase().includes('sin butacas') && !o.butacas_texto.toLowerCase().includes('premio'));
      const esSoloCandy = !tieneEntradas || (Boolean(o.pelicula_titulo) && (o.pelicula_titulo.toLowerCase().includes('confitería') || o.pelicula_titulo.toLowerCase().includes('candy bar')));

      const entradaValidada = Boolean(o.entrada_validada);
      const candyEntregado = Boolean(o.candy_entregado);
      const canjeadaCompleta = esSoloCandy
        ? candyEntregado
        : (candyItems.length > 0 ? (entradaValidada && candyEntregado) : entradaValidada);

      return {
        id: o.id,
        total: o.total,
        descuento_aplicado: o.descuento_aplicado || 0,
        credito_usado: o.credito_usado || 0,
        estado: o.estado as 'PAGADA' | 'CANCELADA',
        qr_code: o.qr_code,
        codigo_manual: o.codigo_manual,
        entrada_validada: entradaValidada,
        candy_entregado: candyEntregado,
        fecha_compra: o.fecha_compra,
        pelicula_titulo: esSoloCandy ? 'Candy Bar & Confitería' : (o.pelicula_titulo || func?.peliculas?.titulo || 'Película'),
        funcion_horario: esSoloCandy ? '' : (o.funcion_horario || (func ? `${func.formato} ${func.idioma}` : '')),
        butacas_texto: esSoloCandy ? '' : (o.butacas_texto || ''),
        imagen_url: esSoloCandy ? undefined : (poster || o.imagen_url),
        fecha_hora_inicio: esSoloCandy ? undefined : fechaInicio,
        sala_nombre: esSoloCandy ? undefined : salaNombre,
        puedeCancelar: evaluacion.puede,
        motivoNoCancelable: evaluacion.motivo,
        items_candy: candyItems,
        candy_items_texto: candyTexto,
        esSoloCandy,
        canjeadaCompleta
      };
    });
  }

  async refrescarOrdenesSilencioso(): Promise<void> {
    const user = this.authService.usuario();
    if (!user) return;
    try {
      const { data: ordenesData } = await this.supabase
        .from('ordenes_compra')
        .select('*, items_entrada(id, butaca_id, precio_unitario, funciones(id, fecha_hora_inicio, formato, idioma, sala_id, salas(nombre), peliculas(id, titulo, imagen_url)), butacas(fila, columna, tipo)), items_candy(id, cantidad, subtotal, precio_unitario, productos_candy(nombre))')
        .eq('usuario_id', user.id)
        .order('fecha_compra', { ascending: false });

      if (ordenesData) {
        this.ordenes.set(this.mapearOrdenes(ordenesData));
        await this.actualizarMisPeliculas(ordenesData, user.id);
      }
    } catch {
      // Refresco silencioso
    }
  }

  private async actualizarMisPeliculas(ordenesData: any[], userId: string): Promise<void> {
    try {
      const resenasUsuario = await this.resenaService.obtenerPorUsuario(userId);
      const { data: todasPeliculas } = await this.supabase.from('peliculas').select('id, titulo, imagen_url');

      const peliculasMap = new Map<string, PeliculaHistorial>();
      for (const o of ordenesData) {
        if (o.estado !== 'PAGADA') continue;
        // Solo permitir reseñar películas a las que el cliente efectivamente asistió
        if (!o.entrada_validada) continue;
        const tit = (o.pelicula_titulo || '').trim();
        if (!tit || tit.toLowerCase().includes('solo confitería') || tit.toLowerCase().includes('candy bar')) continue;

        const func = o.items_entrada?.[0]?.funciones;
        const peliDb = todasPeliculas?.find(p => p.titulo.toLowerCase() === tit.toLowerCase());
        const peliId = func?.peliculas?.id || peliDb?.id;
        const imgUrl = func?.peliculas?.imagen_url || peliDb?.imagen_url || o.imagen_url || 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=500';
        const fechaFunc = func?.fecha_hora_inicio || o.fecha_compra;
        const formatoIdioma = o.funcion_horario || (func ? `${func.formato} ${func.idioma}` : '');
        const clave = peliId || tit.toLowerCase();

        if (!peliculasMap.has(clave)) {
          const resenaExistente = peliId 
            ? resenasUsuario.find(r => r.pelicula_id === peliId)
            : null;

          peliculasMap.set(clave, {
            peliculaId: peliId,
            peliculaTitulo: tit,
            imagenUrl: imgUrl,
            formatoIdioma: formatoIdioma,
            fechaUltimaFuncion: fechaFunc,
            cantidadEntradas: o.items_entrada?.length || 1,
            resena: resenaExistente || null
          });
        } else {
          const entry = peliculasMap.get(clave)!;
          entry.cantidadEntradas += (o.items_entrada?.length || 1);
        }
      }
      this.misPeliculas.set(Array.from(peliculasMap.values()));
    } catch (e) {
      console.error('Error actualizando mis películas:', e);
    }
  }

  // Suscripción reactiva Supabase Realtime a actualizaciones de validación QR / Candy
  private suscribirOrdenesRealtime(userId: string): void {
    if (this.canalRealtime) return;

    this.canalRealtime = this.supabase
      .channel(`ordenes-cliente-${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'ordenes_compra',
          filter: `usuario_id=eq.${userId}`
        },
        (payload: any) => {
          const updated = payload.new;
          if (!updated) return;

          this.ordenes.update(lista =>
            lista.map(item => {
              if (item.id === updated.id) {
                const evaluacion = this.evaluarCancelacion(updated, item.fecha_hora_inicio);
                const entradaValidada = Boolean(updated.entrada_validada);
                const candyEntregado = Boolean(updated.candy_entregado);
                const canjeadaCompleta = item.esSoloCandy
                  ? candyEntregado
                  : (item.items_candy && item.items_candy.length > 0 ? (entradaValidada && candyEntregado) : entradaValidada);
                return {
                  ...item,
                  estado: updated.estado,
                  entrada_validada: entradaValidada,
                  candy_entregado: candyEntregado,
                  canjeadaCompleta,
                  puedeCancelar: evaluacion.puede,
                  motivoNoCancelable: evaluacion.motivo
                };
              }
              return item;
            })
          );

          // Disparar sincronización silenciosa para refrescar "Mis Películas" en tiempo real
          this.refrescarOrdenesSilencioso();
        }
      )
      .subscribe();
  }

  // Actualiza los datos personales del usuario en Supabase (usuarios y auth)
  async guardarDatosPersonales(): Promise<void> {
    const user = this.authService.usuario();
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
      // 1. Actualizar en tabla publica usuarios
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

      // 2. Sincronizar metadata en auth de Supabase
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

      // 3. Actualizar estado local reactivo
      this.perfil.update(p => p ? {
        ...p,
        nombre: nom,
        apellido: ape,
        fecha_nacimiento: fnIso ?? undefined,
        tipo_sangre: ts ?? undefined,
        color_ojos: co ?? undefined,
        dias_vacaciones: dv
      } : null);

      this.mensajeDatosExito.set('¡Tus datos personales fueron actualizados correctamente!');
    } catch (err: any) {
      console.error('Error al guardar datos:', err);
      this.mensajeDatosError.set(err?.message || 'Ocurrió un error al guardar los cambios.');
    } finally {
      this.guardandoDatos.set(false);
    }
  }

  // Regla de Negocio RN-12: Cancelación permitida hasta 2 horas antes de la función
  private evaluarCancelacion(orden: any, fechaHoraInicio?: string): { puede: boolean; motivo?: string } {
    if (orden.estado === 'CANCELADA') {
      return { puede: false, motivo: 'Entrada cancelada (saldo acreditado)' };
    }
    if (orden.entrada_validada) {
      return { puede: false, motivo: 'Entrada ya validada en sala' };
    }

    if (fechaHoraInicio) {
      const inicioMs = new Date(fechaHoraInicio).getTime();
      const ahoraMs = Date.now();
      const dosHorasMs = 2 * 60 * 60 * 1000;

      if (inicioMs <= ahoraMs) {
        return { puede: false, motivo: 'La función ya comenzó o finalizó' };
      }
      if (inicioMs - ahoraMs < dosHorasMs) {
        return { puede: false, motivo: 'No cancelable (faltan menos de 2 hs para la función)' };
      }
    }

    return { puede: true };
  }

  // Modal QR
  async abrirModalQr(orden: OrdenUsuario): Promise<void> {
    this.ordenSeleccionadaQr.set(orden);
    this.codigoCopiado.set(false);
    try {
      const url = await QRCode.toDataURL(orden.qr_code, {
        width: 260,
        margin: 1,
        color: {
          dark: '#000000',
          light: '#ffffff'
        }
      });
      this.qrDataUrl.set(url);
      this.modalQrAbierto.set(true);
    } catch (err) {
      console.error('Error generando QR:', err);
    }
  }

  cerrarModalQr(): void {
    this.modalQrAbierto.set(false);
    this.ordenSeleccionadaQr.set(null);
  }

  async copiarCodigoManual(codigo: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(codigo);
      this.codigoCopiado.set(true);
      setTimeout(() => this.codigoCopiado.set(false), 2500);
    } catch (err) {
      console.error(err);
    }
  }

  // Cancelación modal
  iniciarCancelacion(orden: OrdenUsuario): void {
    if (!orden.puedeCancelar) return;
    this.modalCancelarError.set(null);
    this.ordenACancelar.set(orden);
    this.modalCancelarAbierto.set(true);
  }

  cerrarModalCancelar(): void {
    if (this.procesandoCancelacion()) return;
    this.modalCancelarAbierto.set(false);
    this.modalCancelarError.set(null);
    this.ordenACancelar.set(null);
  }

  // RN-12: Cancelación de entrada y acreditación de saldo virtual
  async confirmarCancelacion(): Promise<void> {
    const orden = this.ordenACancelar();
    if (!orden || this.procesandoCancelacion()) return;

    this.procesandoCancelacion.set(true);
    this.modalCancelarError.set(null);
    this.mensajeExito.set(null);
    this.mensajeError.set(null);

    try {
      // Verificación en tiempo real contra Supabase para evitar carrera con el escaneo QR del empleado
      const { data: ordenActual, error: errVerif } = await this.supabase
        .from('ordenes_compra')
        .select('estado, entrada_validada')
        .eq('id', orden.id)
        .single();

      if (errVerif || !ordenActual) {
        this.modalCancelarError.set('No se pudo verificar el estado actual de la entrada en el servidor.');
        this.procesandoCancelacion.set(false);
        return;
      }

      if (ordenActual.entrada_validada) {
        this.modalCancelarError.set('La entrada ya fue validada por el personal de sala y no puede ser cancelada.');
        this.procesandoCancelacion.set(false);
        await this.refrescarOrdenesSilencioso();
        return;
      }

      if (ordenActual.estado === 'CANCELADA') {
        this.modalCancelarError.set('La entrada ya se encuentra cancelada.');
        this.procesandoCancelacion.set(false);
        await this.refrescarOrdenesSilencioso();
        return;
      }

      // 1. Marcar la orden como CANCELADA en Supabase (libera las butacas en tiempo real)
      const { error: errOrden } = await this.supabase
        .from('ordenes_compra')
        .update({ estado: 'CANCELADA' })
        .eq('id', orden.id);

      if (errOrden) throw errOrden;

      // 2. Acreditar el saldo a la billetera virtual del usuario (RF-04, RN-12)
      const nuevoSaldo = (this.perfil()?.saldo_credito || 0) + Number(orden.total);
      const { error: errSaldo } = await this.supabase
        .from('usuarios')
        .update({ saldo_credito: nuevoSaldo })
        .eq('id', this.perfil()!.id);

      if (errSaldo) throw errSaldo;

      this.mensajeExito.set(`Entrada para "${orden.pelicula_titulo}" cancelada con éxito. Se acreditaron $${orden.total} en tu billetera virtual.`);
      this.modalCancelarAbierto.set(false);
      this.ordenACancelar.set(null);

      // Recargar datos actualizados
      await this.cargarDatosPerfil();
    } catch (err: any) {
      console.error(err);
      this.mensajeError.set('No se pudo procesar la cancelación. Intentalo nuevamente.');
    } finally {
      this.procesandoCancelacion.set(false);
    }
  }

  // RF-21: Descarga directa de Ticket PDF oficial
  async descargarTicketPdf(orden: OrdenUsuario): Promise<void> {
    if (this.descargandoTicketPdfId()) return;
    this.descargandoTicketPdfId.set(orden.id);

    try {
      await this.ticketPdfService.descargarTicketPdf({
        codigoManual: orden.codigo_manual,
        qrCode: orden.qr_code,
        peliculaTitulo: orden.pelicula_titulo,
        formatoIdioma: orden.funcion_horario || 'FUNCIÓN GENERAL',
        salaNombre: orden.sala_nombre || 'Sala Principal',
        fechaHoraFuncion: orden.fecha_hora_inicio,
        butacasTexto: orden.butacas_texto,
        candyItemsTexto: orden.candy_items_texto,
        totalPagado: orden.total,
        descuento: orden.descuento_aplicado,
        nombreTitular: this.perfil()?.nombre,
        email: this.perfil()?.email,
        fechaCompra: orden.fecha_compra
      });
    } catch (err) {
      console.error('Error al generar PDF del ticket:', err);
    } finally {
      this.descargandoTicketPdfId.set(null);
    }
  }

  // RF-32: Métodos de Gestión de Calificaciones y Reseñas en Mis Películas
  abrirModalCalificar(peli: PeliculaHistorial): void {
    this.peliculaACalificar.set(peli);
    this.mensajeResenaExito.set(null);
    this.mensajeResenaError.set(null);

    if (peli.resena) {
      this.estrellasSeleccionadas.set(peli.resena.estrellas);
      this.comentarioResena.set(peli.resena.comentario);
    } else {
      this.estrellasSeleccionadas.set(5);
      this.comentarioResena.set('');
    }
    this.modalCalificarAbierto.set(true);
  }

  cerrarModalCalificar(): void {
    if (this.guardandoResena()) return;
    this.modalCalificarAbierto.set(false);
    this.peliculaACalificar.set(null);
  }

  setHover(n: number): void {
    this.estrellasHover.set(n);
  }

  setEstrellas(n: number): void {
    this.estrellasSeleccionadas.set(n);
  }

  async guardarCalificacion(): Promise<void> {
    const user = this.authService.usuario();
    const peli = this.peliculaACalificar();
    if (!user || !peli) return;

    if (!peli.peliculaId) {
      this.mensajeResenaError.set('No se pudo asociar la película en la base de datos.');
      return;
    }

    const comentario = this.comentarioResena().trim();
    if (!comentario) {
      this.mensajeResenaError.set('Por favor escribí un comentario sobre la película.');
      return;
    }

    this.guardandoResena.set(true);
    this.mensajeResenaExito.set(null);
    this.mensajeResenaError.set(null);

    const { data: resenaGuardada, error } = await this.resenaService.guardarResena(
      peli.peliculaId,
      user.id,
      this.estrellasSeleccionadas(),
      comentario,
      peli.resena?.id
    );

    this.guardandoResena.set(false);

    if (error) {
      this.mensajeResenaError.set('Ocurrió un error al guardar la opinión. Intentalo nuevamente.');
    } else {
      // Actualizar estado local reactivo
      this.misPeliculas.update(list => list.map(item => {
        if (item.peliculaId === peli.peliculaId || item.peliculaTitulo === peli.peliculaTitulo) {
          return {
            ...item,
            resena: resenaGuardada || {
              id: peli.resena?.id || 'temp',
              pelicula_id: peli.peliculaId!,
              usuario_id: user.id,
              estrellas: this.estrellasSeleccionadas(),
              comentario,
              created_at: new Date().toISOString()
            }
          };
        }
        return item;
      }));

      this.mensajeResenaExito.set('¡Tu calificación y opinión fueron guardadas con éxito!');
      setTimeout(() => {
        this.cerrarModalCalificar();
      }, 1400);
    }
  }

  async eliminarCalificacion(peli: PeliculaHistorial): Promise<void> {
    if (!peli.resena?.id) return;
    const { error } = await this.resenaService.eliminarResena(peli.resena.id);
    if (!error) {
      this.misPeliculas.update(list => list.map(item => {
        if (item.peliculaId === peli.peliculaId) {
          return { ...item, resena: null };
        }
        return item;
      }));
    }
  }
}