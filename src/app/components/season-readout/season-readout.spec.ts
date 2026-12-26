import { TestBed } from '@angular/core/testing';
import { MatSelect } from '@angular/material/select';
import { By } from '@angular/platform-browser';
import { SeasonReadout } from './season-readout';

describe('SeasonReadout', () => {
  async function openSeason() {
    const fixture = TestBed.createComponent(SeasonReadout);
    fixture.componentRef.setInput('chartName', 'Relative standing');
    fixture.componentRef.setInput('rows', document.createElement('div'));
    fixture.componentRef.setInput('readings', [
      { season: 2024, detail: 'Previous' },
      { season: 2025, detail: 'Current' },
    ]);
    fixture.detectChanges();
    const select = fixture.debugElement.query(By.directive(MatSelect));
    const picker: MatSelect = select.componentInstance;
    picker.focus();
    picker.open();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(picker.panelOpen).toBe(true);
    return { picker, trigger: select.nativeElement as HTMLElement };
  }

  it('keeps list scrolling usable and dismisses when page scrolling hides the trigger', async () => {
    const { picker, trigger } = await openSeason();
    const bounds = jest.spyOn(trigger, 'getBoundingClientRect');
    bounds.mockReturnValue(new DOMRect(0, -50, 94, 44));
    picker.panel.nativeElement.dispatchEvent(new Event('scroll'));
    expect(picker.panelOpen).toBe(true);

    bounds.mockReturnValue(new DOMRect(0, -20, 94, 44));
    window.dispatchEvent(new Event('scroll'));
    expect(picker.panelOpen).toBe(true);

    bounds.mockReturnValue(new DOMRect(0, -50, 94, 44));
    window.dispatchEvent(new Event('scroll'));
    expect(picker.panelOpen).toBe(false);
  });

  it('dismisses on viewport resize without changing the season or losing focus', async () => {
    const { picker, trigger } = await openSeason();
    window.dispatchEvent(new Event('resize'));
    expect(picker.panelOpen).toBe(false);
    expect(picker.triggerValue).toBe('2025');
    expect(document.activeElement).toBe(trigger);
  });
});
