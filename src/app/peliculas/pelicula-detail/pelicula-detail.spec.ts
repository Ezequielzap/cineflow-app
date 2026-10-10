import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PeliculaDetail } from './pelicula-detail';

describe('PeliculaDetail', () => {
  let component: PeliculaDetail;
  let fixture: ComponentFixture<PeliculaDetail>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PeliculaDetail],
      providers: [provideRouter([])]
    }).compileComponents();

    fixture = TestBed.createComponent(PeliculaDetail);
    fixture.componentRef.setInput('peliculaId', '1');
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
