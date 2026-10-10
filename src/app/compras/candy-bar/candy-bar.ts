import { Component, computed, inject, signal, OnInit, OnDestroy } from '@angular/core';
import { Router } from '@angular/router';
import { CandyService } from '../../core/services/candy';
import { CompraStore } from '../../core/services/compra.store';

// Componente del Candy Bar (catalogo gastronomico y combos).
// Permite anadir articulos de confiteria al pedido o continuar directamente al checkout.
// Calcula subtotales en vivo reactivamente mediante Angular Signals.
@Component({
  selector: 'app-candy-bar',
  templateUrl: './candy-bar.html',
  styleUrl: './candy-bar.css',
})
export class CandyBar implements OnInit, OnDestroy {
  private readonly router = inject(Router);
  readonly candyService = inject(CandyService);
  readonly compraStore = inject(CompraStore);

  // Listener para refrescar stock al volver a la pestana
  private focusHandler = () => {
    this.candyService.cargarProductos();
  };

  // Categoria activa para filtrado por solapas (TODOS, COMBOS, POCHOCLOS, BEBIDAS)
  readonly categoriaActiva = signal<'TODOS' | 'COMBOS' | 'POCHOCLOS' | 'BEBIDAS'>('TODOS');

  // Atajos directos al estado del Carrito
  readonly funcion = this.compraStore.funcion;
  readonly pelicula = this.compraStore.pelicula;
  readonly butacas = this.compraStore.butacas;
  readonly cantidades = this.compraStore.cantidadesCandy;
  readonly subtotalEntradas = this.compraStore.subtotalEntradas;

  // Productos de confiteria filtrados segun la categoria seleccionada
  readonly productosFiltrados = computed(() => {
    const todos = this.candyService.productos();
    const cat = this.categoriaActiva();
    if (cat === 'TODOS') return todos;
    return todos.filter(p => p.categoria === cat);
  });

  // Subtotal acumulado de confiteria calculado reactivamente
  readonly subtotalCandy = computed(() => {
    return this.compraStore.calcularSubtotalCandy(this.candyService.productos());
  });

  // Total consolidado (entradas a sala + confiteria)
  readonly totalGeneral = computed(() => {
    return this.subtotalEntradas() + this.subtotalCandy();
  });

  constructor() {
    this.candyService.cargarProductos();
  }

  ngOnInit(): void {
    this.candyService.cargarProductos();
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', this.focusHandler);
    }
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', this.focusHandler);
    }
  }

  // Cambia la categoria activa en la botonera superior
  setCategoria(cat: 'TODOS' | 'COMBOS' | 'POCHOCLOS' | 'BEBIDAS'): void {
    this.categoriaActiva.set(cat);
  }

  // Metodos del carrito para cada tarjeta de producto
  obtenerCantidad(productoId: string): number {
    return this.cantidades()[productoId] || 0;
  }

  sumar(productoId: string): void {
    this.compraStore.agregarProducto(productoId);
  }

  restar(productoId: string): void {
    this.compraStore.quitarProducto(productoId);
  }

  // Navegacion de retorno
  volverAtras(): void {
    const f = this.funcion();
    if (f) {
      this.router.navigate(['/butacas', f.id]);
    } else {
      this.router.navigate(['/']);
    }
  }

  // Continua hacia el checkout
  continuarAlPago(): void {
    if (!this.funcion() && this.subtotalCandy() <= 0) {
      return;
    }
    this.router.navigate(['/checkout']);
  }
}