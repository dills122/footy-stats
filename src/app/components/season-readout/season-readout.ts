import {
  afterNextRender,
  Component,
  computed,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { formatSeason } from '@app/utils/format-season';
import type { ECharts } from 'echarts/core';

interface SeasonReading {
  season: number;
  detail: string;
  hasRows?: boolean;
}

@Component({
  selector: 'app-season-readout',
  template: `
    @if (reading(); as current) {
      <div>
        <label>
          Season
          <select
            #season
            [attr.aria-label]="chartName() + ' season'"
            (change)="selectSeason(season.selectedIndex)"
          >
            @for (row of readings(); track row.season; let i = $index) {
              <option [selected]="i === index()">{{ row.season }}</option>
            }
          </select>
        </label>
        <button
          type="button"
          [disabled]="current.hasRows === false"
          (click)="viewRows(current.season)"
        >
          View season data
        </button>
      </div>
      <p aria-live="polite" aria-atomic="true">
        {{ formatSeason(current.season) }} · {{ current.detail }}
      </p>
    }
  `,
  styles: `
    :host {
      display: block;
      border-top: 1px solid var(--app-border);
      padding-block: 8px;
      color: var(--app-text-strong);
      font-size: 0.9rem;
      line-height: 1.5;
    }
    div {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 4px 12px;
    }
    select,
    button {
      min-height: 44px;
      font: inherit;
      color: inherit;
      cursor: pointer;
    }
    select {
      padding-inline: 8px;
      background: var(--app-surface-solid);
      border: 1px solid var(--app-border);
      border-radius: 6px;
    }
    button {
      background: none;
      border: 0;
      text-decoration: underline;
      text-underline-offset: 3px;
    }
    button:disabled {
      cursor: default;
      text-decoration: none;
      opacity: 0.65;
    }
    p {
      margin: 6px 0;
      overflow-wrap: anywhere;
    }
  `,
})
export class SeasonReadout {
  readonly chartName = input.required<string>();
  readonly readings = input.required<readonly SeasonReading[]>();
  readonly rows = input.required<HTMLElement>();
  readonly selectedSeason = input<number | null>(null);
  readonly seasonChange = output<number>();
  readonly openRows = output<number>();
  private readonly injector = inject(Injector);
  protected readonly formatSeason = formatSeason;
  protected readonly index = linkedSignal(() => {
    const rows = this.readings();
    const selected = this.selectedSeason();
    const index = rows.findIndex((row) => row.season === selected);
    return index < 0 ? rows.length - 1 : index;
  });
  protected readonly reading = computed(() => this.readings()[this.index()]);

  protected viewRows(season: number) {
    this.openRows.emit(season);
    afterNextRender(
      () => {
        const target =
          this.rows().querySelector<HTMLElement>(`[data-season="${season}"]`) ?? this.rows();
        target.focus();
        target.scrollIntoView({ block: 'center' });
      },
      { injector: this.injector }
    );
  }

  private chart?: ECharts;

  protected selectSeason(index: number) {
    this.index.set(index);
    this.seasonChange.emit(this.readings()[index].season);
    this.chart?.dispatchAction({ type: 'updateAxisPointer', seriesIndex: 0, dataIndex: index });
  }

  bindChart(chart: ECharts) {
    this.chart = chart;
    // Category axes report the original category index even when the plot is zoomed.
    chart.on('updateAxisPointer', (event) => {
      const { axesInfo } = event as { axesInfo?: { axisDim: string; value: number }[] };
      const index = axesInfo?.find((axis) => axis.axisDim === 'x')?.value;
      if (index !== undefined && this.readings()[index]) this.index.set(index);
    });
  }
}
