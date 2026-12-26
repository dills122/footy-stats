import { Directive, ElementRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatMenuTrigger } from '@angular/material/menu';
import { MatSelect } from '@angular/material/select';
import { NavigationStart, Router } from '@angular/router';
import { EMPTY, filter, fromEvent, map, merge, switchMap } from 'rxjs';

@Directive({ selector: '[appDismissOverlay]' })
export class DismissOverlay {
  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const trigger =
      inject(MatSelect, { self: true, optional: true }) ?? inject(MatMenuTrigger, { self: true });
    const opened =
      trigger instanceof MatSelect
        ? trigger.openedChange
        : merge(
            trigger.menuOpened.pipe(map(() => true)),
            trigger.menuClosed.pipe(map(() => false))
          );

    const dismiss = merge(
      inject(Router).events.pipe(filter((event) => event instanceof NavigationStart)),
      fromEvent(window, 'resize'),
      // Window scroll excludes scrolling within the list of options.
      fromEvent(window, 'scroll').pipe(
        filter(() => {
          const { top, bottom } = host.getBoundingClientRect();
          return bottom <= 0 || top >= window.innerHeight;
        })
      )
    );

    opened
      .pipe(
        switchMap((isOpen) => (isOpen ? dismiss : EMPTY)),
        takeUntilDestroyed()
      )
      .subscribe(() => {
        if (trigger instanceof MatSelect) {
          trigger.close();
        } else {
          // Focus first so Material's focus restoration cannot scroll back to the trigger.
          if (trigger.restoreFocus) trigger.focus('program', { preventScroll: true });
          trigger.closeMenu();
        }
      });
  }
}
