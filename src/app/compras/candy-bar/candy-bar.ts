import { Component, computed, inject, signal, OnInit, OnDestroy } from '@angular/core';
import { Router } from '@angular/router';
import { CandyService } from '../../core/services/candy';
import { CompraStore } from '../../core/services/compra.store';

@Component({
  selector: 'app-candy-bar',
  templateUrl: './candy-bar.html',
  styleUrl: './candy-bar.css',
})
export class CandyBar implements OnInit, OnDestroy {
  private readonly router = inject(Router);
  readonly candyService = inject(CandyService);
  readonly compraStore = inject(CompraStore);

  private focusHandler = () => {
    this.candyService.cargarProductos();
  };

  // Filtro de categorías del Candy
  readonly categoriaActiva = signal<'TODOS' | 'COMBOS' | 'POCHOCLOS' | 'BEBIDAS'>('TODOS');

  // Atajos directos al estado del Carrito
  readonly funcion = this.compraStore.funcion;
  readonly pelicula = this.compraStore.pelicula;
  readonly butacas = this.compraStore.butacas;
  readonly cantidades = this.compraStore.cantidadesCandy;
  readonly subtotalEntradas = this.compraStore.subtotalEntradas;

  // Productos filtrados según la categoría activa usando computed()
  readonly productosFiltrados = computed(() => {
    const todos = this.candyService.productos();
    const cat = this.categoriaActiva();
    if (cat === 'TODOS') return todos;
    return todos.filter(p => p.categoria === cat);
  });

  // Subtotal de Candy Bar y Total General calculados en vivo
  readonly subtotalCandy = computed(() => {
    return this.compraStore.calcularSubtotalCandy(this.candyService.productos());
  });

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

  // Filtrado por categoría
  setCategoria(cat: 'TODOS' | 'COMBOS' | 'POCHOCLOS' | 'BEBIDAS'): void {
    this.categoriaActiva.set(cat);
  }

  // Métodos del carrito para cada tarjeta de producto
  obtenerCantidad(productoId: string): number {
    return this.cantidades()[productoId] || 0;
  }

  sumar(productoId: string): void {
    this.compraStore.agregarProducto(productoId);
  }

  restar(productoId: string): void {
    this.compraStore.quitarProducto(productoId);
  }

  // Navegación inteligente
  volverAtras(): void {
    const f = this.funcion();
    if (f) {
      this.router.navigate(['/butacas', f.id]);
    } else {
      this.router.navigate(['/']);
    }
  }

  continuarAlPago(): void {
    // Si es compra solo de confitería, debe tener al menos 1 producto seleccionado
    if (!this.funcion() && this.subtotalCandy() <= 0) {
      return;
    }
    // Navegamos a la pantalla de pago y confirmación
    this.router.navigate(['/checkout']);
  }
}