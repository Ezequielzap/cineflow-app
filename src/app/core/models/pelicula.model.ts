//Define los tipos de datos principales

export type ClasificacionEdad = 'ATP' | '+13' | '+18';//utilizada luego para validar la fecha de nacimiento en el checkout.

export type FormatoPelicula = '2D' | '3D' | '4D' | '5D';

export type IdiomaPelicula = 'Castellano' | 'Subtitulada';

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
  precio_preventa?: number | null;
  activa: boolean;
  created_at?: string;
}
