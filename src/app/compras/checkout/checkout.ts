import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { CompraStore, OrdenConfirmada } from '../../core/services/compra.store';
import { CandyService } from '../../core/services/candy';
import { SupabaseService } from '../../core/services/supabase';
import { AuthService } from '../../core/services/auth';
import { CuponService } from '../../core/services/cupon';

@Component({
  selector: 'app-checkout',
  imports: [FormsModule, RouterLink, DatePipe],
  templateUrl: './checkout.html',
  styleUrl: './checkout.css',
})
export class Checkout {
  readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly supabase = inject(SupabaseService);
  readonly compraStore = inject(CompraStore);
  readonly candyService = inject(CandyService);
  readonly cuponService = inject(CuponService);

  // Atajos a los datos del carrito
  readonly funcion = this.compraStore.funcion;
  readonly pelicula = this.compraStore.pelicula;
  readonly butacas = this.compraStore.butacas;
  readonly subtotalEntradas = this.compraStore.subtotalEntradas;

  // Formulario del Comprador
  email = signal<string>('');
  nombreTitular = signal<string>('');
  dniTitular = signal<string>('');
  fechaNacimiento = signal<string>(''); // Formato DD/MM/AAAA

  // RF-04: Billetera virtual y saldo de crédito
  saldoDisponible = signal<number>(0);
  usarSaldoCredito = signal<boolean>(false);

  // RN-10: Puntos de fidelización acumulados
  puntosActuales = signal<number>(0);

  // Datos de tarjeta
  numeroTarjeta = signal<string>('');
  fechaVencimiento = signal<string>('');
  cvvTarjeta = signal<string>('');

  // Método de Pago interactivo
  metodoPago = signal<'TARJETA' | 'MERCADOPAGO'>('TARJETA');

  // Términos y condiciones (desmarcados por defecto)
  aceptaDbox = signal<boolean>(false);
  aceptaMenores = signal<boolean>(false);
  aceptaTerminos = signal<boolean>(false);

  // Cupones de descuento
  cuponInput = signal<string>('');
  cuponAplicado = signal<{ id: string; codigo: string; porcentaje: number } | null>(null);
  errorCupon = signal<string | null>(null);
  validandoCupon = signal<boolean>(false);

  // Estado de procesamiento
  procesandoPago = signal<boolean>(false);
  errorCheckout = signal<string | null>(null);

  // Items de Candy Bar elegidos
  readonly itemsCandy = computed(() => {
    return this.compraStore.obtenerItemsCandyCompletos(this.candyService.productos());
  });

  readonly subtotalCandy = computed(() => {
    return this.compraStore.calcularSubtotalCandy(this.candyService.productos());
  });

  readonly subtotalSinDescuento = computed(() => {
    return this.subtotalEntradas() + this.subtotalCandy();
  });

  // Cálculo del descuento
  readonly montoDescuento = computed(() => {
    const cup = this.cuponAplicado();
    if (!cup) return 0;
    return Math.round((this.subtotalSinDescuento() * cup.porcentaje) / 100);
  });

  // Total antes de aplicar crédito de billetera
  readonly totalConDescuento = computed(() => {
    return Math.max(0, this.subtotalSinDescuento() - this.montoDescuento());
  });

  // Cuánto crédito se descuenta realmente (RF-04)
  readonly creditoADescontar = computed(() => {
    if (!this.usarSaldoCredito() || this.saldoDisponible() <= 0) return 0;
    return Math.min(this.totalConDescuento(), this.saldoDisponible());
  });

  // Saldo restante final a abonar con tarjeta o Mercado Pago
  readonly totalFinal = computed(() => {
    return Math.max(0, this.totalConDescuento() - this.creditoADescontar());
  });

  // RN-10: Puntos de fidelización generados por la compra (1 peso = 1 punto)
  readonly puntosAEstePedido = computed(() => {
    return Math.round(this.totalConDescuento());
  });

  // Auto-formateo de Fecha de Nacimiento en formato DD/MM/AAAA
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
    this.fechaNacimiento.set(val);
  }

  // RN-07: Cálculo de Edad del comprador a partir de DD/MM/AAAA
  readonly edadComprador = computed(() => {
    const fn = this.fechaNacimiento();
    if (!fn || fn.length !== 10) return null;

    const partes = fn.split('/');
    if (partes.length !== 3) return null;

    const dia = parseInt(partes[0], 10);
    const mes = parseInt(partes[1], 10) - 1;
    const anio = parseInt(partes[2], 10);

    if (isNaN(dia) || isNaN(mes) || isNaN(anio)) return null;

    const nacimiento = new Date(anio, mes, dia);
    if (
      nacimiento.getFullYear() !== anio ||
      nacimiento.getMonth() !== mes ||
      nacimiento.getDate() !== dia
    ) {
      return null;
    }

    const hoy = new Date();
    if (anio < 1900 || nacimiento > hoy) return null;

    let edad = hoy.getFullYear() - anio;
    const m = hoy.getMonth() - mes;
    if (m < 0 || (m === 0 && hoy.getDate() < dia)) {
      edad--;
    }

    return edad >= 0 && edad <= 120 ? edad : null;
  });

  // RN-07: Validador de restricción etaria
  readonly bloqueoPorEdad = computed(() => {
    const p = this.pelicula();
    const edad = this.edadComprador();
    if (!p || edad === null) return null;

    if (p.clasificacion === '+13' && edad < 13) {
      return 'La película es clasificación +13 y la edad declarada es menor. No es posible proceder con la compra.';
    }
    if (p.clasificacion === '+18' && edad < 18) {
      return 'La película es clasificación +18 y la edad declarada es menor. Compra estrictamente prohibida.';
    }
    return null;
  });

  // Validación integral y estricta de todos los campos obligatorios
  readonly formularioValido = computed(() => {
    // 1. Datos personales obligatorios
    const emailOk = this.email().trim().length > 3 && this.email().includes('@') && this.email().includes('.');
    const nombreOk = this.nombreTitular().trim().length >= 3;
    const dniOk = this.dniTitular().trim().length >= 7; // DNI argentino de 7 u 8 dígitos

    if (!emailOk || !nombreOk || !dniOk) {
      return false;
    }

    // 2. Fecha de nacimiento y control de edad
    if (this.edadComprador() === null || this.bloqueoPorEdad() !== null) {
      return false;
    }

    // 3. Términos y condiciones obligatorios
    if (!this.aceptaTerminos()) {
      return false;
    }

    // 4. Validación de campos según método de pago seleccionado (solo si queda saldo a pagar)
    if (this.totalFinal() > 0 && this.metodoPago() === 'TARJETA') {
      const numTarjetaClean = this.numeroTarjeta().replace(/\s/g, '');
      if (numTarjetaClean.length < 15) return false;
      if (this.fechaVencimiento().length !== 5) return false;
      if (this.cvvTarjeta().length < 3) return false;
    }

    return true;
  });

  constructor() {
    const tieneEntradas = !!this.funcion() && this.butacas().length > 0;
    const tieneCandy = Object.keys(this.compraStore.cantidadesCandy()).length > 0;
    if (!tieneEntradas && !tieneCandy) {
      this.router.navigate(['/']);
      return;
    }
    const user = this.authService.usuario();
    if (user) {
      if (user.email) this.email.set(user.email);
      const nombre = user.user_metadata?.['nombre_completo'];
      if (nombre) this.nombreTitular.set(nombre);
      this.cargarSaldoUsuario(user.id);
    }
  }

  async cargarSaldoUsuario(userId: string) {
    const { data } = await this.supabase
      .from('usuarios')
      .select('saldo_credito, puntos_fidelidad, fecha_nacimiento, nombre, apellido')
      .eq('id', userId)
      .single();

    if (data) {
      if (data.saldo_credito > 0) {
        this.saldoDisponible.set(data.saldo_credito);
      }
      if (data.puntos_fidelidad) {
        this.puntosActuales.set(data.puntos_fidelidad);
      }
      if (data.fecha_nacimiento && !this.fechaNacimiento()) {
        const partes = data.fecha_nacimiento.split('-');
        if (partes.length === 3) {
          const [yyyy, mm, dd] = partes;
          this.fechaNacimiento.set(`${dd}/${mm}/${yyyy}`);
        }
      }
      if (data.nombre && !this.nombreTitular()) {
        const nomCompleto = `${data.nombre} ${data.apellido || ''}`.trim();
        this.nombreTitular.set(nomCompleto);
      }
    }
  }

  // Auto-formateo de fecha de vencimiento MM/AA
  formatearVencimiento(event: Event): void {
    const input = event.target as HTMLInputElement;
    let val = input.value.replace(/\D/g, '');
    if (val.length > 4) val = val.substring(0, 4);

    if (val.length >= 3) {
      val = val.substring(0, 2) + '/' + val.substring(2);
    }
    input.value = val;
    this.fechaVencimiento.set(val);
  }

  // Auto-formateo de número de tarjeta en bloques de 4
  formatearTarjeta(event: Event): void {
    const input = event.target as HTMLInputElement;
    let val = input.value.replace(/\D/g, '').substring(0, 16);
    val = val.replace(/(\d{4})(?=\d)/g, '$1 ');
    input.value = val;
    this.numeroTarjeta.set(val);
  }

  // Filtro estricto para solo números en DNI o CVV
  filtrarSoloNumeros(event: Event, tipo: 'dniTitular' | 'cvvTarjeta'): void {
    const input = event.target as HTMLInputElement;
    const val = input.value.replace(/\D/g, '');
    input.value = val;
    if (tipo === 'dniTitular') {
      this.dniTitular.set(val);
    } else {
      this.cvvTarjeta.set(val);
    }
  }

  // RN-08 y RN-09: Cupones de descuento validados contra Supabase
  async aplicarCupon(): Promise<void> {
    this.errorCupon.set(null);
    const cod = this.cuponInput().trim().toUpperCase();

    if (!cod) return;

    this.validandoCupon.set(true);
    try {
      const res = await this.cuponService.validarCupon(
        cod,
        this.authService.usuario()?.id,
        this.edadComprador()
      );

      if (res.valido && res.cupon) {
        this.cuponAplicado.set({
          id: res.cupon.id,
          codigo: res.cupon.codigo,
          porcentaje: res.cupon.porcentaje_descuento
        });
      } else {
        this.cuponAplicado.set(null);
        this.errorCupon.set(res.mensajeError || 'Código de cupón inexistente o inactivo.');
      }
    } catch (e) {
      console.error(e);
      this.errorCupon.set('Error al validar cupón. Por favor intentá nuevamente.');
    } finally {
      this.validandoCupon.set(false);
    }
  }

  quitarCupon(): void {
    this.cuponAplicado.set(null);
    this.cuponInput.set('');
    this.errorCupon.set(null);
  }

  // RN-14: Simulación de Pago y creación de orden
  async procesarCompra(): Promise<void> {
    if (!this.formularioValido() || this.procesandoPago()) {
      return;
    }

    this.procesandoPago.set(true);
    this.errorCheckout.set(null);

    try {
      const tokenRandom = Math.random().toString(36).substring(2, 8).toUpperCase();
      const qrToken = `CF-${Date.now()}-${tokenRandom}`;
      const codigoManual = `CF-${tokenRandom}`;

      const esSoloCandy = !this.funcion() || this.butacas().length === 0;

      const { data: ordenCreada, error: errOrden } = await this.supabase
        .from('ordenes_compra')
        .insert({
          usuario_id: this.authService.usuario()?.id ?? null,
          email_contacto: this.email(),
          pelicula_titulo: this.pelicula()?.titulo || 'Candy Bar (Solo Confitería)',
          funcion_horario: this.funcion() 
            ? `${this.funcion()?.formato || '2D'} ${this.funcion()?.idioma || 'CASTELLANO'}`
            : 'Retiro en Mostrador',
          butacas_texto: this.butacas().length > 0 ? this.butacas().map(b => b.codigo).join(', ') : 'Solo Confitería',
          total: this.totalFinal() + this.creditoADescontar(),
          descuento_aplicado: this.montoDescuento(),
          credito_usado: this.creditoADescontar(),
          cupon_id: this.cuponAplicado()?.id ?? null,
          estado: 'PAGADA',
          qr_code: qrToken,
          codigo_manual: codigoManual,
          entrada_validada: esSoloCandy,
          candy_entregado: false,
        })
        .select()
        .single();

      if (errOrden) {
        console.warn('Simulando guardado local por fallo en Supabase:', errOrden);
      }

      // 1. Persistir las butacas compradas en items_entrada (RF-14, RF-15)
      if (ordenCreada?.id && this.funcion()?.id && this.butacas().length > 0) {
        let mapIds = new Map<string, string>();
        const faltantes = this.butacas().some(b => !b.id);
        if (faltantes) {
          const { data: dbButacas } = await this.supabase
            .from('butacas')
            .select('id, fila, columna');
          dbButacas?.forEach(dbB => mapIds.set(`${dbB.fila}-${dbB.columna}`, dbB.id));
        }

        const itemsEntrada = this.butacas().map(b => {
          const p = this.pelicula();
          const basePrecio = (p?.en_preventa && p?.precio_preventa != null && Number(p.precio_preventa) > 0)
            ? Number(p.precio_preventa)
            : Number(this.funcion()!.precio_base);
          const butacaUuid = b.id || mapIds.get(b.codigo);
          return {
            orden_id: ordenCreada.id,
            funcion_id: this.funcion()!.id,
            butaca_id: butacaUuid,
            precio_unitario: basePrecio + (b.precioAdicional || 0)
          };
        }).filter(item => !!item.butaca_id);

        if (itemsEntrada.length > 0) {
          const { error: errEntradas } = await this.supabase.from('items_entrada').insert(itemsEntrada);
          if (errEntradas) console.error('Error guardando items_entrada:', errEntradas);
        }
      }

      // 2. Persistir los items de Candy Bar en items_candy
      if (ordenCreada?.id && this.itemsCandy().length > 0) {
        const itemsCandyDb = this.itemsCandy().map(item => ({
          orden_id: ordenCreada.id,
          producto_candy_id: item.producto.id,
          cantidad: item.cantidad,
          precio_unitario: item.producto.precio,
          subtotal: item.subtotal
        }));
        const { error: errCandy } = await this.supabase.from('items_candy').insert(itemsCandyDb);
        if (errCandy) console.error('Error guardando items_candy:', errCandy);
      }

      // Si el usuario está registrado: actualizar crédito usado y acreditar puntos de fidelización (RN-10)
      if (this.authService.usuario()) {
        const puntosGanados = this.puntosAEstePedido();
        const nuevosPuntos = (this.puntosActuales() || 0) + puntosGanados;
        const nuevoSaldo = this.creditoADescontar() > 0
          ? Math.max(0, this.saldoDisponible() - this.creditoADescontar())
          : this.saldoDisponible();

        await this.supabase
          .from('usuarios')
          .update({
            saldo_credito: nuevoSaldo,
            puntos_fidelidad: nuevosPuntos
          })
          .eq('id', this.authService.usuario()!.id);

        this.saldoDisponible.set(nuevoSaldo);
        this.puntosActuales.set(nuevosPuntos);
        this.authService.refrescarPuntos();
      }

      const ordenFinal: OrdenConfirmada = {
        ordenId: ordenCreada?.id || `ORD-${Date.now()}`,
        email: this.email(),
        nombreTitular: this.nombreTitular(),
        pelicula: this.pelicula(),
        funcion: this.funcion(),
        butacas: this.butacas(),
        candyItems: this.itemsCandy(),
        subtotalEntradas: this.subtotalEntradas(),
        subtotalCandy: this.subtotalCandy(),
        descuento: this.montoDescuento(),
        totalPagado: this.totalFinal(),
        puntosGanados: this.authService.usuario() ? this.puntosAEstePedido() : undefined,
        qrCode: qrToken,
        codigoManual: codigoManual,
        fechaCompra: new Date().toISOString(),
      };

      this.compraStore.guardarOrdenConfirmada(ordenFinal);
      this.compraStore.limpiarCarrito();

      this.router.navigate(['/confirmacion']);
    } catch (err: any) {
      this.errorCheckout.set('Ocurrió un error al procesar el pago. Por favor intentá nuevamente.');
      console.error(err);
    } finally {
      this.procesandoPago.set(false);
    }
  }
}