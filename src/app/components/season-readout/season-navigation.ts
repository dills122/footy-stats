import { ViewportScroller } from '@angular/common';
import { ElementRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, Scroll } from '@angular/router';

// Mark only in-place season changes. Normal navigation and browser history keep router scrolling.
export function injectSeasonNavigation() {
  const router = inject(Router);
  const marker = Symbol('season');
  const viewport = inject(ViewportScroller);
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
    if (!(event instanceof Scroll)) return;
    const navigation = router.lastSuccessfulNavigation;
    if (navigation?.id !== event.routerEvent.id || navigation.extras.info !== marker) return;
    // Cancel the router's smooth scroll to the top, then finish any interrupted row jump.
    const position = viewport.getScrollPosition();
    queueMicrotask(() => {
      viewport.scrollToPosition(position, { behavior: 'instant' });
      host.querySelector('[data-season]:focus')?.scrollIntoView({ block: 'center' });
    });
  });
  return marker;
}
