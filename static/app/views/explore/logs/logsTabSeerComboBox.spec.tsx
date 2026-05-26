import type {Location} from 'history';

import type {AskSeerSearchQuery} from 'sentry/components/searchQueryBuilder/askSeerCombobox/types';
import {getLogsSeerLocationQuery} from 'sentry/views/explore/logs/logsTabSeerComboBox';
import {Mode} from 'sentry/views/explore/queryParams/mode';
import {VisualizeFunction} from 'sentry/views/explore/queryParams/visualize';
import {ChartType} from 'sentry/views/insights/common/components/chart';

const pageDatetime = {
  start: null,
  end: null,
  period: '7d',
  utc: null,
};

function seerResult(overrides: Partial<AskSeerSearchQuery>): AskSeerSearchQuery {
  return {
    query: '',
    sort: '',
    groupBys: [],
    statsPeriod: '',
    start: null,
    end: null,
    mode: 'logs',
    visualizations: [],
    ...overrides,
  };
}

function aggregateFields(query: Location['query']) {
  const rawFields = query.aggregateField;
  const fields = Array.isArray(rawFields) ? rawFields : rawFields ? [rawFields] : [];
  return fields.map(field => JSON.parse(String(field)));
}

function locationWithQuery(query: Location['query']): Location {
  return {
    action: 'PUSH',
    hash: '',
    key: '',
    pathname: '/organizations/org-slug/explore/logs/',
    query,
    search: '',
    state: undefined,
  };
}

describe('getLogsSeerLocationQuery', () => {
  it('applies raw logs response without aggregate visualization params', () => {
    const {query} = getLogsSeerLocationQuery({
      currentLocation: locationWithQuery({}),
      currentAggregateFields: [new VisualizeFunction('count(message)')],
      pageDatetime,
      result: seerResult({
        query: 'severity:error',
        sort: '-timestamp',
        statsPeriod: '24h',
        visualizations: [{chartType: ChartType.LINE, yAxes: ['count(message)']}],
      }),
    });

    expect(query).toMatchObject({
      logsQuery: 'severity:error',
      logsSortBys: ['-timestamp'],
      mode: Mode.SAMPLES,
      statsPeriod: '24h',
    });
    expect(query.aggregateField).toBeUndefined();
    expect(query.logsAggregateSortBys).toBeUndefined();
  });

  it('applies aggregate count response with aggregate sort', () => {
    const {query} = getLogsSeerLocationQuery({
      currentLocation: locationWithQuery({}),
      currentAggregateFields: [new VisualizeFunction('count(message)')],
      pageDatetime,
      result: seerResult({
        mode: 'aggregates',
        sort: '-count(message)',
        visualizations: [{chartType: ChartType.BAR, yAxes: ['count(message)']}],
      }),
    });

    expect(query.mode).toBe(Mode.AGGREGATE);
    expect(query.logsAggregateSortBys).toEqual(['-count(message)']);
    expect(query.logsSortBys).toBeUndefined();
    expect(aggregateFields(query)).toEqual([
      {chartType: ChartType.BAR, yAxes: ['count(message)']},
    ]);
  });

  it('applies aggregate payload percentile visualization and sort', () => {
    const {query} = getLogsSeerLocationQuery({
      currentLocation: locationWithQuery({}),
      currentAggregateFields: [new VisualizeFunction('count(message)')],
      pageDatetime,
      result: seerResult({
        mode: 'aggregates',
        sort: '-p90(payload_size)',
        visualizations: [{chartType: ChartType.LINE, yAxes: ['p90(payload_size)']}],
      }),
    });

    expect(query.mode).toBe(Mode.AGGREGATE);
    expect(query.logsAggregateSortBys).toEqual(['-p90(payload_size)']);
    expect(aggregateFields(query)).toEqual([
      {chartType: ChartType.LINE, yAxes: ['p90(payload_size)']},
    ]);
  });

  it('does not serialize chart type when Seer does not return one', () => {
    const {query} = getLogsSeerLocationQuery({
      currentLocation: locationWithQuery({}),
      currentAggregateFields: [new VisualizeFunction('count(message)')],
      pageDatetime,
      result: seerResult({
        mode: 'aggregates',
        visualizations: [{yAxes: ['count(message)']}],
      }),
    });

    expect(aggregateFields(query)).toEqual([{yAxes: ['count(message)']}]);
  });

  it('orders grouped aggregate fields before returned visualizations', () => {
    const {query} = getLogsSeerLocationQuery({
      currentLocation: locationWithQuery({}),
      currentAggregateFields: [
        new VisualizeFunction('count(message)'),
        {groupBy: 'severity'},
      ],
      pageDatetime,
      result: seerResult({
        mode: 'aggregates',
        groupBys: ['service.name', 'environment'],
        sort: '-p95(payload_size)',
        visualizations: [{chartType: ChartType.AREA, yAxes: ['p95(payload_size)']}],
      }),
    });

    expect(aggregateFields(query)).toEqual([
      {groupBy: 'service.name'},
      {groupBy: 'environment'},
      {chartType: ChartType.AREA, yAxes: ['p95(payload_size)']},
    ]);
  });

  it('clears stale aggregate params when switching to samples mode', () => {
    const {query} = getLogsSeerLocationQuery({
      currentLocation: locationWithQuery({
        logsAggregateSortBys: ['-count(message)'],
        aggregateField: [
          JSON.stringify({chartType: ChartType.BAR, yAxes: ['count(message)']}),
        ],
      }),
      currentAggregateFields: [new VisualizeFunction('count(message)')],
      pageDatetime,
      result: seerResult({
        query: 'severity:error',
        sort: '-timestamp',
        mode: 'logs',
      }),
    });

    expect(query.mode).toBe(Mode.SAMPLES);
    expect(query.logsSortBys).toEqual(['-timestamp']);
    expect(query.logsAggregateSortBys).toBeUndefined();
    expect(query.aggregateField).toBeUndefined();
  });

  it('clears stale samples sort when switching to aggregate mode', () => {
    const {query} = getLogsSeerLocationQuery({
      currentLocation: locationWithQuery({
        logsSortBys: ['-timestamp'],
      }),
      currentAggregateFields: [new VisualizeFunction('count(message)')],
      pageDatetime,
      result: seerResult({
        mode: 'aggregates',
        sort: '-count(message)',
        visualizations: [{chartType: ChartType.BAR, yAxes: ['count(message)']}],
      }),
    });

    expect(query.mode).toBe(Mode.AGGREGATE);
    expect(query.logsAggregateSortBys).toEqual(['-count(message)']);
    expect(query.logsSortBys).toBeUndefined();
  });

  it('uses nullable query updates for datetime params', () => {
    const relativeQuery = getLogsSeerLocationQuery({
      currentLocation: locationWithQuery({
        end: '2024-06-02T00:00:00.000Z',
        start: '2024-06-01T00:00:00.000Z',
        utc: 'true',
      }),
      currentAggregateFields: [new VisualizeFunction('count(message)')],
      pageDatetime,
      result: seerResult({
        query: 'severity:error',
        statsPeriod: '24h',
      }),
    }).query;

    expect(relativeQuery.statsPeriod).toBe('24h');
    expect(relativeQuery.start).toBeUndefined();
    expect(relativeQuery.end).toBeUndefined();
    expect(relativeQuery.utc).toBeUndefined();

    const absoluteQuery = getLogsSeerLocationQuery({
      currentLocation: locationWithQuery({
        statsPeriod: '7d',
      }),
      currentAggregateFields: [new VisualizeFunction('count(message)')],
      pageDatetime,
      result: seerResult({
        end: '2024-06-02T00:00:00Z',
        start: '2024-06-01T00:00:00Z',
      }),
    }).query;

    expect(absoluteQuery.start).toBe(new Date('2024-06-01T00:00:00').toISOString());
    expect(absoluteQuery.end).toBe(new Date('2024-06-02T00:00:00').toISOString());
    expect(absoluteQuery.statsPeriod).toBeUndefined();
  });

  it('preserves the current aggregate visualization when Seer omits one', () => {
    const {query} = getLogsSeerLocationQuery({
      currentLocation: locationWithQuery({}),
      currentAggregateFields: [
        {groupBy: 'severity'},
        new VisualizeFunction('count(message)', {chartType: ChartType.LINE}),
      ],
      pageDatetime,
      result: seerResult({
        mode: 'aggregates',
        groupBys: ['service.name'],
        sort: '-count(message)',
      }),
    });

    expect(aggregateFields(query)).toEqual([
      {groupBy: 'service.name'},
      {chartType: ChartType.LINE, yAxes: ['count(message)']},
    ]);
  });
});
