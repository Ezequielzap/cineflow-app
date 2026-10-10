import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SalaButacas } from './sala-butacas';

describe('SalaButacas', () => {
  let component: SalaButacas;
  let fixture: ComponentFixture<SalaButacas>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SalaButacas],
      providers: [provideRouter([])]
    }).compileComponents();

    fixture = TestBed.createComponent(SalaButacas);
    fixture.componentRef.setInput('funcionId', '1');
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
