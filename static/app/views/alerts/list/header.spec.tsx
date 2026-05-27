import {ProjectFixture} from 'sentry-fixture/project';

import {initializeOrg} from 'sentry-test/initializeOrg';
import {render, screen} from 'sentry-test/reactTestingLibrary';

import {PageFiltersStore} from 'sentry/components/pageFilters/store';
import {ProjectsStore} from 'sentry/stores/projectsStore';
import {AlertHeader} from 'sentry/views/alerts/list/header';

describe('AlertHeader', () => {
  const project = ProjectFixture();
  const {organization} = initializeOrg();
  beforeEach(() => {
    PageFiltersStore.init();
    PageFiltersStore.onInitializeUrlState({
      projects: [parseInt(project.id, 10)],
      environments: [],
      datetime: {
        period: '7d',
        start: null,
        end: null,
        utc: null,
      },
    });
    ProjectsStore.init();
    ProjectsStore.loadInitialData([project]);
  });

  it('should render alert header with tabs and settings action', () => {
    render(<AlertHeader activeTab="stream" />, {
      organization,
    });
    expect(screen.getByRole('tab', {name: 'Alert Rules'})).toBeInTheDocument();
    expect(screen.getByRole('tab', {name: 'History'})).toBeInTheDocument();
    expect(screen.getByRole('button', {name: 'Settings'})).toBeInTheDocument();
  });
});
