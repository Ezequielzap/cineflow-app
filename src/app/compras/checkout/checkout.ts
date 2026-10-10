import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { CompraStore, OrdenConfirmada } from '../../core/services/compra.store';
import { CandyService } from '../../core/services/candy';
import { SupabaseService } from '../../core/services/supabase';
import { AuthService } from '../../core/services/auth';
import { CuponService } from '../../core/services/cupon';

// Componente de Checkout (Pasarela de Pago y Facturacion).
// Implementa:
// - RN-07: Validacion estricta de restriccion etaria segun fecha de nacimiento (+13, +18).
// - RN-08 y RN-09: Aplicacion y validacion de cupones de descuento (primera compra y mayores de 50 anos).
// - RN-10: Acumulacion de 1 punto por cada $1 abonado para clientes autenticados.
// - RN-12: Utilizacion de saldo de credito disponible por cancelaciones previas.
// - RN-13 y RN-14: Emision de orden transaccional con codigo QR unico y codigo alfanumerico de contingencia.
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

  // Atajos directos a la informacion del carrito en memoria
  readonly funcion = this.compraStore.funcion;
  readonly pelicula = this.compraStore.pelicula;
  readonly butacas = this.compraStore.butacas;
  readonly subtotalEntradas = this.compraStore.subtotalEntradas;

  // Formulario del comprador
  email = signal<string>('');
  nombreTitular = signal<string>('');
  dniTitular = signal<string>('');
  fechaNacimiento = signal<string>(''); // Formato DD/MM/AAAA para calculo etario

  // Billetera virtual y saldo de credito por cancelaciones (RN-12)
  saldoDisponible = signal<number>(0);
  usarSaldoCredito = signal<boolean>(false);

  // Puntos de fidelizacion acumulados en la cuenta (RN-10)
  puntosActuales = signal<number>(0);

  // Datos simulados de tarjeta de credito / debito
  numeroTarjeta = signal<string>('');
  fechaVencimiento = signal<string>('');
  cvvTarjeta = signal<string>('');

  // Selector interactivo de metodo de pago
  metodoPago = signal<'TARJETA' | 'MERCADOPAGO'>('TARJETA');

  // Terminos, condiciones y declaraciones juradas
  aceptaDbox = signal<boolean>(false);
  aceptaMenores = signal<boolean>(false);
  aceptaTerminos = signal<boolean>(false);

  // Estado de aplicacion de cupones comerciales
  cuponInput = signal<string>('');
  cuponAplicado = signal<{ id: string; codigo: string; porcentaje: number } | null>(null);
  errorCupon = signal<string | null>(null);
  validandoCupon = signal<boolean>(false);

  // Estado de ejecucion de la transaccion
  procesandoPago = signal<boolean>(false);
  errorCheckout = signal<string | null>(null);

  // Items de confiteria seleccionados en el Candy Bar
  readonly itemsCandy = computed(() => {
    return this.compraStore.obtenerItemsCandyCompletos(this.candyService.productos());
  });

  // Subtotal de confiteria
  readonly subtotalCandy = computed(() => {
    return this.compraStore.calcularSubtotalCandy(this.candyService.productos());
  });

  // Subtotal consolidado antes de cupones y creditos
  readonly subtotalSinDescuento = computed(() => {
    return this.subtotalEntradas() + this.subtotalCandy();
  });

  // Monto bonificado por el cupon aplicado
  readonly montoDescuento = computed(() => {
    const cup = this.cuponAplicado();
    if (!cup) return 0;
    return Math.round((this.subtotalSinDescuento() * cup.porcentaje) / 100);
  });

  // Total intermedio con descuento aplicado
  readonly totalConDescuento = computed(() => {
    return Math.max(0, this.subtotalSinDescuento() - this.montoDescuento());
  });

  // Importe de saldo de credito a debitar de la billetera virtual
  readonly creditoADescontar = computed(() => {
    if (!this.usarSaldoCredito() || this.saldoDisponible() <= 0) return 0;
    return Math.min(this.totalConDescuento(), this.saldoDisponible());
  });

  // Monto final neto a abonar por pasarela
  readonly totalFinal = computed(() => {
    return Math.max(0, this.totalConDescuento() - this.creditoADescontar());
  });

  // Puntos de fidelizacion que acreditara esta compra (1 peso abonado = 1 punto) (RN-10)
  readonly puntosAEstePedido = computed(() => {
    return Math.round(this.totalConDescuento());
  });

  // Formatea interactivamente la fecha de nacimiento ingresada como DD/MM/AAAA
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

  // Calcula reactivamente la edad en anos cumplidos del comprador (RN-07)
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

  // Bloqueo estricto por restriccion de edad segun clasificacion (RN-07)
  readonly bloqueoPorEdad = computed(() => {
    const p = this.pelicula();
    const edad = this.edadComprador();
    if (!p || edad === null) return null;

    if (p.clasificacion === '+13' && edad < 13) {
      return 'La pelicula es clasificacion +13 y la edad declarada es menor. No es posible proceder con la compra.';
    }
    if (p.clasificacion === '+18' && edad < 18) {
      return 'La pelicula es clasificacion +18 y la edad declarada es menor. Compra estrictamente prohibida.';
    }
    return null;
  });

  // Validador integral de todos los campos obligatorios del checkout
  readonly formularioValido = computed(() => {
    const emailOk = this.email().trim().length > 3 && this.email().includes('@') && this.email().includes('.');
    const nombreOk = this.nombreTitular().trim().length >= 3;
    const dniOk = this.dniTitular().trim().length >= 7;

    const fn = this.fechaNacimiento().trim();
    const fechaOk = fn.length === 10 && this.edadComprador() !== null;
    const edadSinBloqueo = this.bloqueoPorEdad() === null;

    const esSoloCandy = !this.funcion() || this.butacas().length === 0;
    const terminoMenoresOk = esSoloCandy || this.pelicula()?.clasificacion === 'ATP' || this.aceptaMenores();
    const terminosGeneralesOk = this.aceptaTerminos();

    let pagoOk = false;
    if (this.totalFinal() === 0) {
      pagoOk = true;
    } else if (this.metodoPago() === 'MERCADOPAGO') {
      pagoOk = true;
    } else {
      const numClean = this.numeroTarjeta().replace(/\s/g, '');
      const numOk = numClean.length >= 15 && numClean.length <= 16;
      const vencOk = this.fechaVencimiento().length === 5;
      const cvvOk = this.cvvTarjeta().length >= 3;
      pagoOk = numOk && vencOk && cvvOk;
    }

    return emailOk && nombreOk && dniOk && fechaOk && edadSinBloqueo && terminoMenoresOk && terminosGeneralesOk && pagoOk;
  });

  constructor() {
    this.precargarDatosUsuario();
  }

  // Autocompleta datos del perfil si el usuario ya esta logueado
  private async precargarDatosUsuario(): Promise<void> {
    const user = this.authService.usuario();
    if (!user) return;

    this.email.set(user.email || '');

    const { data } = await this.supabase
      .from('usuarios')
      .select('nombre, apellido, fecha_nacimiento, saldo_credito, puntos_fidelidad')
      .eq('id', user.id)
      .maybeSingle();

    if (data) {
      this.saldoDisponible.set(Number(data.saldo_credito || 0));
      this.puntosActuales.set(Number(data.puntos_fidelidad || 0));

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

  // Autoformatea el vencimiento MM/AA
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

  // Autoformatea el numero de tarjeta en bloques de 4 digitos
  formatearTarjeta(event: Event): void {
    const input = event.target as HTMLInputElement;
    let val = input.value.replace(/\D/g, '').substring(0, 16);
    val = val.replace(/(\d{4})(?=\d)/g, '$1 ');
    input.value = val;
    this.numeroTarjeta.set(val);
  }

  // Filtra la entrada permitiendo unicamente caracteres numericos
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

  // Aplica y valida un cupon comercial contra Supabase (RN-08, RN-09)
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
        this.errorCupon.set(res.mensajeError || 'Codigo de cupon inexistente o inactivo.');
      }
    } catch (e) {
      console.error(e);
      this.errorCupon.set('Error al validar cupon. Por favor intenta nuevamente.');
    } finally {
      this.validandoCupon.set(false);
    }
  }

  // Remueve el cupon aplicado
  quitarCupon(): void {
    this.cuponAplicado.set(null);
    this.cuponInput.set('');
    this.errorCupon.set(null);
  }

  // Ejecuta la transaccion atomica de compra (RN-14)
  // Inserta la orden, persiste butacas en items_entrada, candy en items_candy,
  // descuenta credito virtual, acredita puntos (RN-10) y emite el QR (RN-13)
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
          pelicula_titulo: this.pelicula()?.titulo || 'Candy Bar (Solo Confiteria)',
          funcion_horario: this.funcion() 
            ? `${this.funcion()?.formato || '2D'} ${this.funcion()?.idioma || 'CASTELLANO'}`
            : 'Retiro en Mostrador',
          butacas_texto: this.butacas().length > 0 ? this.butacas().map(b => b.codigo).join(', ') : 'Solo Confiteria',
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

      // 1. Persistir las butacas compradas en items_entrada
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

      // 2. Persistir los articulos de Candy Bar en items_candy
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

      // 3. Si el usuario esta registrado: debitar credito usado y acreditar puntos (RN-10)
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

      // 4. Construir objeto de orden confirmada para el comprobante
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
      this.errorCheckout.set('Ocurrio un error al procesar el pago. Por favor intenta nuevamente.');
      console.error(err);
    } finally {
      this.procesandoPago.set(false);
    }
  }
}