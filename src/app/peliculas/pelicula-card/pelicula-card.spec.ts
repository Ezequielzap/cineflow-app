import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PeliculaCard } from './pelicula-card';
import { Pelicula } from '../../core/models/pelicula.model';

describe('PeliculaCard', () => {
  let component: PeliculaCard;
  let fixture: ComponentFixture<PeliculaCard>;

  const mockPelicula: Pelicula = {
    id: '1',
    titulo: 'Pelicula Demo',
    sinopsis: 'Sinopsis demo',
    duracion_minutos: 120,
    imagen_url: '',
    generos: ['Accion'],
    clasificacion: 'ATP',
    formato: '2D',
    idioma: 'Castellano',
    fecha_estreno: '2026-10-10',
    en_preventa: false,
    activa: true
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PeliculaCard],
      providers: [provideRouter([])]
    }).compileComponents();

    fixture = TestBed.createComponent(PeliculaCard);
    fixture.componentRef.setInput('pelicula', mockPelicula);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
