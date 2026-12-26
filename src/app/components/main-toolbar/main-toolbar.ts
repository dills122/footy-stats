import { Component, inject } from '@angular/core';
import { DismissOverlay } from '@app/directives/dismiss-overlay';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatToolbarModule } from '@angular/material/toolbar';
import { RouterModule } from '@angular/router';
import { ThemeService } from '../../services/theme.service';

import { archiveNavigation } from '../../navigation';

@Component({
  selector: 'app-main-toolbar',
  imports: [
    DismissOverlay,
    MatSelectModule,
    RouterModule,
    MatToolbarModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
  ],
  templateUrl: './main-toolbar.html',
  styleUrl: './main-toolbar.scss',
})
export class MainToolbar {
  protected readonly navigation = archiveNavigation;
  protected readonly themeService = inject(ThemeService);
}
