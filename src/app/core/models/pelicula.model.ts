export type ClasificacionEdad = 'ATP'|'+13'|'+18';
export type FormatoPelicula = '2D'|'3D'|'4D'|'5D';
export type IdiomaPelicula = 'Castellano'|'Subtitulada';

//definimos la interfaz de la pelicula = a la de supabese

export interface Pelicula {
  id: string;
  titulo: string;
  sinopsis: string;
  duracion_minutos: number;
  imagen_url: string;
  generos: string[];
  clasificacion: ClasificacionEdad;
  formato: FormatoPelicula;
  idioma: IdiomaPelicula;
  fecha_estreno: string;
  en_preventa: boolean;
  precio_preventa?: number | null; // Opcional porque solo aplica en preventa
  activa: boolean;
  created_at?: string;
}



