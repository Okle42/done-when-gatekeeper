import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge, Box, Checkbox, Heading, Inline, Lozenge, LoadingButton, ProgressBar,
  SectionMessage, Stack, Strong, Text, TextArea, xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const VERDICT = {
  ready: { label: 'Ready to build', appearance: 'success', bar: 'success' },
  'needs-work': { label: 'Needs work', appearance: 'moved', bar: 'default' },
  'not-ready': { label: 'Not ready', appearance: 'removed', bar: 'default' },
};

const STATUS = {
  pass: { label: 'OK', appearance: 'success' },
  info: { label: 'NOTE', appearance: 'default' },
  warn: { label: 'WEAK', appearance: 'moved' },
  fail: { label: 'MISSING', appearance: 'removed' },
};

const TITLES = { why: 'Why', doneWhen: 'Done when', limits: 'Limits', outOfScope: 'Out of scope' };
const ORDER = ['doneWhen', 'limits', 'outOfScope', 'why'];

const rowStyle = xcss({
  paddingBlock: 'space.075',
  borderBottomWidth: 'border.width',
  borderBottomStyle: 'solid',
  borderBottomColor: 'color.border',
});

const hintStyle = xcss({ paddingInlineStart: 'space.300' });

function CheckRow({ check }) {
  const s = STATUS[check.status] || STATUS.info;
  return (
    <Box xcss={rowStyle}>
      <Stack space="space.050">
        <Inline space="space.100" alignBlock="center">
          <Lozenge appearance={s.appearance}>{s.label}</Lozenge>
          <Strong>{check.label}</Strong>
        </Inline>
        <Text>{check.detail}</Text>
        {(check.items || []).slice(0, 4).map((item, i) => (
          <Box key={i} xcss={hintStyle}>
            <Text>“{item.text}” — {item.hint}</Text>
          </Box>
        ))}
      </Stack>
    </Box>
  );
}

function linesOf(draft) {
  return (draft || []).join('\n');
}

const App = () => {
  const [state, setState] = useState({ loading: true });
  const [drafts, setDrafts] = useState({});
  const [include, setInclude] = useState({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);

  const load = async (message) => {
    setState((s) => ({ ...s, loading: true }));
    try {
      const data = await invoke('check');
      const sugg = data.result.suggestions || {};
      const nextDrafts = {};
      const nextInclude = {};
      for (const key of ORDER) {
        if ((sugg[key] || []).length > 0) {
          nextDrafts[key] = linesOf(sugg[key]);
          nextInclude[key] = data.result.missing.includes(key);
        }
      }
      setDrafts(nextDrafts);
      setInclude(nextInclude);
      setState({ loading: false, ...data });
      setNotice(message || null);
    } catch (e) {
      setState({ loading: false, error: e.message || String(e) });
    }
  };

  useEffect(() => { load(); }, []);

  const apply = async () => {
    setSaving(true);
    try {
      const sections = {};
      for (const key of ORDER) {
        if (include[key] && drafts[key]) {
          sections[key] = drafts[key].split('\n').map((l) => l.trim()).filter(Boolean);
        }
      }
      const out = await invoke('apply', { sections });
      await load(out.added.length
        ? `Added to the description: ${out.added.join(', ')}. Fill in the ___ blanks.`
        : 'Nothing selected to add.');
    } catch (e) {
      setNotice(`Could not update the description: ${e.message || e}`);
    } finally {
      setSaving(false);
    }
  };

  if (state.error) {
    return (
      <SectionMessage appearance="error" title="The check could not run">
        <Text>{state.error}</Text>
      </SectionMessage>
    );
  }
  if (!state.result) {
    return <ProgressBar isIndeterminate ariaLabel="Checking this work item" />;
  }

  const { result } = state;
  const v = VERDICT[result.verdict];
  const draftKeys = ORDER.filter((k) => drafts[k] !== undefined);
  const anySelected = draftKeys.some((k) => include[k]);

  return (
    <Stack space="space.200">
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center" spread="space-between">
          <Inline space="space.100" alignBlock="center">
            <Lozenge appearance={v.appearance} isBold>{v.label}</Lozenge>
            <Badge max={100} appearance={result.verdict === 'ready' ? 'added' : result.verdict === 'not-ready' ? 'removed' : 'default'}>{result.score}</Badge>
            <Text>/ 100</Text>
          </Inline>
          <LoadingButton appearance="subtle" isLoading={state.loading} onClick={() => load()}>Check again</LoadingButton>
        </Inline>
        <ProgressBar value={result.score / 100} appearance={v.bar} ariaLabel={`Score ${result.score} of 100`} />
        <Text>
          Can someone else build this and know when it is done? Checked: a “Done when” anyone can run, limits as measured numbers, what is out of scope, and why.
        </Text>
      </Stack>

      {notice && (
        <SectionMessage appearance="information">
          <Text>{notice}</Text>
        </SectionMessage>
      )}

      <Stack space="space.0">
        {result.checks.map((c) => <CheckRow key={c.id} check={c} />)}
      </Stack>

      {draftKeys.length > 0 && (
        <Stack space="space.150">
          <Heading size="small">Drafts for what is missing</Heading>
          <Text>Edit, tick what to add, and it is appended to the description. Your existing text is never changed. Blanks (___) are for you to fill — or ask the Done-When Gatekeeper agent in Rovo to fill them from the issue's context.</Text>
          {draftKeys.map((key) => (
            <Stack key={key} space="space.050">
              <Checkbox
                label={TITLES[key]}
                isChecked={!!include[key]}
                onChange={() => setInclude({ ...include, [key]: !include[key] })}
              />
              <TextArea
                value={drafts[key]}
                minimumRows={Math.min(6, drafts[key].split('\n').length + 1)}
                resize="vertical"
                onChange={(e) => setDrafts({ ...drafts, [key]: e.target.value })}
              />
            </Stack>
          ))}
          <Inline>
            <LoadingButton appearance="primary" isLoading={saving} isDisabled={!anySelected} onClick={apply}>
              Add selected to description
            </LoadingButton>
          </Inline>
        </Stack>
      )}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
