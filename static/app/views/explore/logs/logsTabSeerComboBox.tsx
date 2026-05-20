import {useCallback} from 'react';
import {mutationOptions} from '@tanstack/react-query';
import type {Location} from 'history';

import {useAnalyticsArea} from 'sentry/components/analyticsArea';
import {usePageFilters} from 'sentry/components/pageFilters/usePageFilters';
import {useAiQueryContext} from 'sentry/components/searchQueryBuilder/askSeerCombobox/aiQueryContext';
import {AskSeerPollingComboBox} from 'sentry/components/searchQueryBuilder/askSeerCombobox/askSeerPollingComboBox';
import type {
  AskSeerSearchQuery,
  SeerRawResponse,
  SeerRawResponseItem,
} from 'sentry/components/searchQueryBuilder/askSeerCombobox/types';
import {
  buildSeerDateTimeSelection,
  transformSeerResponse,
  useInitialSeerQuery,
  useSelectedProjectIds,
  useSelectedProjectIdsForMutation,
} from 'sentry/components/searchQueryBuilder/askSeerCombobox/useSeerComboBoxSetup';
import {useSearchQueryBuilder} from 'sentry/components/searchQueryBuilder/context';
import {ConfigStore} from 'sentry/stores/configStore';
import type {DateString} from 'sentry/types/core';
import {trackAnalytics} from 'sentry/utils/analytics';
import {fetchMutation} from 'sentry/utils/queryClient';
import {useLocation} from 'sentry/utils/useLocation';
import {useNavigate} from 'sentry/utils/useNavigate';
import {useOrganization} from 'sentry/utils/useOrganization';
import {LOGS_QUERY_KEY} from 'sentry/views/explore/contexts/logs/logsPageParams';
import {
  LOGS_AGGREGATE_SORT_BYS_KEY,
  LOGS_SORT_BYS_KEY,
} from 'sentry/views/explore/contexts/logs/sortBys';
import {
  defaultVisualizes,
  LOGS_AGGREGATE_FIELD_KEY,
} from 'sentry/views/explore/logs/logsQueryParams';
import type {
  AggregateField,
  WritableAggregateField,
} from 'sentry/views/explore/queryParams/aggregateField';
import {useQueryParams} from 'sentry/views/explore/queryParams/context';
import {Mode} from 'sentry/views/explore/queryParams/mode';
import {isVisualize} from 'sentry/views/explore/queryParams/visualize';
import {ChartType, isChartType} from 'sentry/views/insights/common/components/chart';

export type {AskSeerSearchQuery};

type Visualization = AskSeerSearchQuery['visualizations'][number];

interface LogsSeerLocationQueryResult {
  groupBys: string[];
  mode: Mode;
  query: Location['query'];
  selection: {
    datetime: {
      end: DateString;
      period: string | null;
      start: DateString;
      utc: boolean | null;
    };
  };
  sort: string;
  visualizes: WritableAggregateField[];
}

function transformLogsSeerVisualizations(
  visualization?: SeerRawResponseItem['visualization']
): Visualization[] {
  return (
    visualization
      ?.map(v => ({
        chartType: isChartType(v?.chart_type) ? v.chart_type : ChartType.LINE,
        yAxes: v?.y_axes ?? [],
      }))
      .filter(v => v.yAxes.length > 0) ?? []
  );
}

function getLogsSeerMode(result: AskSeerSearchQuery): Mode {
  if ((result.groupBys?.length ?? 0) > 0 || result.mode === 'aggregates') {
    return Mode.AGGREGATE;
  }
  return Mode.SAMPLES;
}

function getLogsSeerAggregateFields({
  currentAggregateFields,
  groupBys,
  visualizations,
}: {
  currentAggregateFields: readonly AggregateField[];
  groupBys: string[];
  visualizations: Visualization[];
}): WritableAggregateField[] {
  const existingVisualizes = currentAggregateFields
    .filter(isVisualize)
    .map(visualize => visualize.serialize());
  const seerVisualizes = visualizations.map(({chartType, yAxes}) => ({
    chartType,
    yAxes,
  }));
  const visualizes = seerVisualizes.length
    ? seerVisualizes
    : existingVisualizes.length
      ? existingVisualizes
      : defaultVisualizes(true).map(visualize => visualize.serialize());

  return [...groupBys.map(groupBy => ({groupBy})), ...visualizes];
}

export function getLogsSeerLocationQuery({
  currentAggregateFields,
  currentLocationQuery,
  pageDatetime,
  result,
}: {
  currentAggregateFields: readonly AggregateField[];
  currentLocationQuery: Location['query'];
  pageDatetime: {
    end: DateString;
    period: string | null;
    start: DateString;
    utc: boolean | null;
  };
  result: AskSeerSearchQuery;
}): LogsSeerLocationQueryResult {
  const {
    query: queryToUse,
    groupBys,
    sort,
    statsPeriod,
    start: resultStart,
    end: resultEnd,
    visualizations,
  } = result;

  const mode = getLogsSeerMode(result);
  const datetime = buildSeerDateTimeSelection(
    resultStart,
    resultEnd,
    statsPeriod,
    pageDatetime
  );
  const selection = {
    datetime,
  };
  const newQuery: Location['query'] = {
    ...currentLocationQuery,
    [LOGS_QUERY_KEY]: queryToUse,
    mode,
    start: selection.datetime.start?.toString() ?? null,
    end: selection.datetime.end?.toString() ?? null,
    statsPeriod: selection.datetime.period,
    utc: selection.datetime.utc?.toString() ?? null,
  };

  let visualizes: WritableAggregateField[] = [];
  if (mode === Mode.AGGREGATE) {
    visualizes = getLogsSeerAggregateFields({
      currentAggregateFields,
      groupBys,
      visualizations,
    });
    newQuery[LOGS_AGGREGATE_FIELD_KEY] = visualizes.map(field => JSON.stringify(field));
    if (sort) {
      newQuery[LOGS_AGGREGATE_SORT_BYS_KEY] = [sort];
    } else {
      delete newQuery[LOGS_AGGREGATE_SORT_BYS_KEY];
    }
    delete newQuery[LOGS_SORT_BYS_KEY];
  } else {
    if (sort) {
      newQuery[LOGS_SORT_BYS_KEY] = [sort];
    } else {
      delete newQuery[LOGS_SORT_BYS_KEY];
    }
    delete newQuery[LOGS_AGGREGATE_SORT_BYS_KEY];
    delete newQuery[LOGS_AGGREGATE_FIELD_KEY];
  }

  return {
    query: newQuery,
    selection,
    mode,
    groupBys,
    visualizes,
    sort,
  };
}

function mapLogsResponseItem(r: SeerRawResponseItem): AskSeerSearchQuery {
  return {
    visualizations: transformLogsSeerVisualizations(r?.visualization),
    query: r?.query ?? '',
    sort: r?.sort ?? '',
    groupBys: r?.group_by ?? [],
    statsPeriod: r?.stats_period ?? '',
    start: r?.start ?? null,
    end: r?.end ?? null,
    mode: r?.mode ?? 'samples',
  };
}

export function LogsTabSeerComboBox() {
  const navigate = useNavigate();
  const location = useLocation();
  const pageFilters = usePageFilters();
  const organization = useOrganization();
  const queryParams = useQueryParams();
  const analyticsArea = useAnalyticsArea();
  const {setRunId} = useAiQueryContext();
  const {askSeerSuggestedQueryRef, enableAISearch} = useSearchQueryBuilder();

  const initialSeerQuery = useInitialSeerQuery();
  const selectedProjectIds = useSelectedProjectIds();
  const selectedProjectIdsForMutation = useSelectedProjectIdsForMutation();

  const logsTabAskSeerMutationOptions = mutationOptions({
    mutationFn: async (queryToSubmit: string) => {
      const user = ConfigStore.get('user');
      const data = await fetchMutation<SeerRawResponse>({
        url: `/organizations/${organization.slug}/search-agent/translate/`,
        method: 'POST',
        data: {
          org_id: organization.id,
          org_slug: organization.slug,
          natural_language_query: queryToSubmit,
          project_ids: selectedProjectIdsForMutation,
          strategy: 'Logs',
          user_email: user?.email,
        },
      });

      return {
        status: 'ok',
        unsupported_reason: data.unsupported_reason,
        queries: data.responses.map(mapLogsResponseItem),
      };
    },
  });

  const applySeerSearchQuery = useCallback(
    (result: AskSeerSearchQuery, runId?: number) => {
      if (!result) {
        return;
      }
      const locationQuery = getLogsSeerLocationQuery({
        result,
        currentLocationQuery: location.query,
        currentAggregateFields: queryParams.aggregateFields,
        pageDatetime: {
          start: pageFilters.selection.datetime.start,
          end: pageFilters.selection.datetime.end,
          period: pageFilters.selection.datetime.period,
          utc: pageFilters.selection.datetime.utc,
        },
      });

      const selection = {
        ...pageFilters.selection,
        datetime: locationQuery.selection.datetime,
      };

      askSeerSuggestedQueryRef.current = JSON.stringify({
        selection,
        query: result.query,
        visualize: locationQuery.visualizes,
        groupBys: locationQuery.groupBys,
        sort: locationQuery.sort,
        mode: locationQuery.mode,
      });
      const visualizeCount = result.visualizations?.length ?? 0;

      trackAnalytics('ai_query.applied', {
        organization,
        area: analyticsArea,
        query: result.query,
        group_by_count: locationQuery.groupBys.length,
        visualize_count: visualizeCount,
      });

      if (runId !== undefined) {
        setRunId(runId);
      }

      navigate(
        {...location, query: locationQuery.query},
        {replace: true, preventScrollReset: true}
      );
    },
    [
      analyticsArea,
      askSeerSuggestedQueryRef,
      location,
      navigate,
      organization,
      pageFilters.selection,
      queryParams.aggregateFields,
      setRunId,
    ]
  );

  const transformResponse = useCallback(
    (response: AskSeerSearchQuery): AskSeerSearchQuery[] =>
      transformSeerResponse(response, mapLogsResponseItem),
    []
  );

  if (!enableAISearch) {
    return null;
  }

  return (
    <AskSeerPollingComboBox<AskSeerSearchQuery>
      initialQuery={initialSeerQuery}
      projectIds={selectedProjectIds}
      strategy="Logs"
      applySeerSearchQuery={applySeerSearchQuery}
      transformResponse={transformResponse}
      fallbackMutationOptions={logsTabAskSeerMutationOptions}
    />
  );
}
