
export interface ProductoCandy {
  id: string;
  nombre: string;
  descripcion: string;
  categoria: 'POCHOCLOS' | 'BEBIDAS' | 'GOLOSINAS' | 'COMBOS';
  precio: number;
  costo_puntos: number;
  imagen_url: string;
  activo: boolean;
}
//items del carrito
export interface ItemCandyPedido {
  producto: ProductoCandy;
  cantidad: number;
}