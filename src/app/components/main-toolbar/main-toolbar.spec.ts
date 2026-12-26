import { MatSelect } from '@angular/material/select';
import { By } from '@angular/platform-browser';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule, MatMenuTrigger } from '@angular/material/menu';
import { MatToolbarModule } from '@angular/material/toolbar';
import { provideRouter, Router } from '@angular/router';
import { APP_THEME_STORAGE_KEY } from '../../services/theme.service';
import { MainToolbar } from './main-toolbar';

describe('MainToolbar', () => {
  let component: MainToolbar;
  let fixture: ComponentFixture<MainToolbar>;

  beforeEach(async () => {
    window.localStorage.removeItem(APP_THEME_STORAGE_KEY);
    document.documentElement.removeAttribute('data-theme');

    await TestBed.configureTestingModule({
      imports: [
        MainToolbar,
        MatToolbarModule,
        MatButtonModule,
        MatIconModule,
        MatMenuModule,
        MatFormFieldModule,
        MatInputModule,
      ],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  function renderToolbar() {
    fixture = TestBed.createComponent(MainToolbar);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  afterEach(() => {
    window.localStorage.removeItem(APP_THEME_STORAGE_KEY);
    document.documentElement.removeAttribute('data-theme');
  });

  it('should create', () => {
    renderToolbar();
    expect(component).toBeTruthy();
  });

  it('links the brand and archive nav item to the root archive page', () => {
    renderToolbar();
    const element: HTMLElement = fixture.nativeElement;

    expect(element.querySelector<HTMLAnchorElement>('.brand')?.getAttribute('href')).toBe('/');
    expect(element.querySelector<HTMLAnchorElement>('.nav-links a')?.getAttribute('href')).toBe(
      '/'
    );
  });

  it('provides a mobile navigation menu trigger', () => {
    renderToolbar();
    const element: HTMLElement = fixture.nativeElement;
    const trigger = element.querySelector<HTMLButtonElement>('.mobile-menu-trigger');

    expect(trigger).toBeTruthy();
    expect(trigger?.getAttribute('aria-label')).toBe('Open site navigation');
  });

  it('closes the persistent toolbar overlays when the route changes', async () => {
    renderToolbar();
    const router = TestBed.inject(Router);
    const picker: MatSelect = fixture.debugElement.query(By.directive(MatSelect)).componentInstance;
    const menu = fixture.debugElement
      .query(By.directive(MatMenuTrigger))
      .injector.get(MatMenuTrigger);

    picker.open();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(picker.panelOpen).toBe(true);
    await router.navigateByUrl('/?page=1');
    expect(picker.panelOpen).toBe(false);

    menu.openMenu();
    fixture.detectChanges();
    expect(menu.menuOpen).toBe(true);
    await router.navigateByUrl('/');
    expect(menu.menuOpen).toBe(false);
  });

  it('provides the three named colour themes in an accessible selector', async () => {
    renderToolbar();
    await fixture.whenStable();
    const select = fixture.debugElement.query(By.directive(MatSelect));
    expect(select.nativeElement.getAttribute('aria-label')).toBe('Colour theme');
    const picker: MatSelect = select.componentInstance;
    picker.open();
    fixture.detectChanges();
    const options: NodeListOf<Element> =
      picker.panel.nativeElement.querySelectorAll('[role="option"]');
    expect(Array.from(options, (option: Element) => option.textContent?.trim())).toEqual([
      'Terrace',
      'Clubhouse',
      'Floodlights',
    ]);
    expect(options[0].getAttribute('aria-selected')).toBe('true');
    picker.close();
  });

  it('changes the active document theme from the selector', () => {
    renderToolbar();
    const picker: MatSelect = fixture.debugElement.query(By.directive(MatSelect)).componentInstance;
    picker.open();
    fixture.detectChanges();
    picker.panel.nativeElement.querySelectorAll('[role="option"]')[1].click();
    fixture.detectChanges();

    expect(document.documentElement.dataset['theme']).toBe('clubhouse');
    expect(window.localStorage.getItem(APP_THEME_STORAGE_KEY)).toBe('clubhouse');
  });

  it.each(['clubhouse', 'floodlights'])(
    'restores the %s option when the toolbar loads',
    async (theme) => {
      window.localStorage.setItem(APP_THEME_STORAGE_KEY, theme);
      renderToolbar();
      await fixture.whenStable();

      const picker: MatSelect = fixture.debugElement.query(
        By.directive(MatSelect)
      ).componentInstance;
      expect(document.documentElement.dataset['theme']).toBe(theme);
      expect(picker.value).toBe(theme);
    }
  );
});
