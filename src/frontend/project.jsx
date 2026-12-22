import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge, Box, Heading, Inline, Link, Lozenge, LoadingButton, ProgressBar,
  SectionMessage, Stack, Strong, Text, xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const VERDICT = {
  ready: { label: 'Ready', appearance: 'success' },
  'needs-work': { label: 'Needs work', appearance: 'moved' },
  'not-ready': { label: 'Not ready', appearance: 'removed' },
};

const rowStyle = xcss({
  paddingBlock: 'space.100',
  borderBottomWidth: 'border.width',
  borderBottomStyle: 'solid',
  borderBottomColor: 'color.border',
});

const App = () => {
  const [state, setState] = useState({ loading: true });
  const load = async () => {
    setState((s) => ({ ...s, loading: true }));
    try {
      const data = await invoke('scan');
      setState({ loading: false, data });
    } catch (e) {
      setState({ loading: false, error: e.message || String(e) });
    }
  };
  useEffect(() => { load(); }, []);

  if (state.error) {
    return (
      <SectionMessage appearance="error" title="The scan could not run">
        <Text>{state.error}</Text>
      </SectionMessage>
    );
  }
  if (!state.data) return <ProgressBar isIndeterminate ariaLabel="Checking the open issues" />;

  const { data } = state;
  const ready = data.checked - data.notReady;
  return (
    <Stack space="space.200">
      <Heading size="medium">Done-When Gatekeeper — {data.projectKey}</Heading>
      <Inline space="space.100" alignBlock="center" spread="space-between">
        <Text>
          <Strong>{ready} of {data.checked}</Strong> open issues are ready to build. The rest say less than someone else needs to build them and know when they are done. Worst first.
        </Text>
        <LoadingButton appearance="subtle" isLoading={state.loading} onClick={load}>Check again</LoadingButton>
      </Inline>
      <ProgressBar value={data.checked ? ready / data.checked : 0} appearance="success" ariaLabel={`${ready} of ${data.checked} ready`} />
      <Stack space="space.0">
        {data.worstFirst.map((r) => {
          const v = VERDICT[r.verdict];
          return (
            <Box key={r.issueKey} xcss={rowStyle}>
              <Inline space="space.150" alignBlock="center">
                <Badge max={100} appearance={r.verdict === 'ready' ? 'added' : r.verdict === 'not-ready' ? 'removed' : 'default'}>{r.score}</Badge>
                <Lozenge appearance={v.appearance}>{v.label}</Lozenge>
                <Link href={`/browse/${r.issueKey}`}>{r.issueKey}</Link>
                <Text>{r.summary}</Text>
                {r.missing.length > 0 && <Text>— missing: {r.missing.join(', ')}</Text>}
              </Inline>
            </Box>
          );
        })}
      </Stack>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
