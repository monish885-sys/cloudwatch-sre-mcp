// @ts-nocheck
import {
  Card,
  CardBody,
  Callout,
  Code,
  Divider,
  Grid,
  H1,
  H2,
  Stat,
  Stack,
  Table,
  Text,
  useHostTheme,
} from "cursor/canvas";

export default function TaskProgressErrorSource() {
  const theme = useHostTheme();

  const nodeFill = theme.fill.secondary;
  const nodeStroke = theme.stroke.primary;
  const sourceFill = theme.fill.tertiary;
  const sourceStroke = theme.accent.primary;
  const mutedFill = theme.fill.primary;
  const mutedStroke = theme.stroke.secondary;
  const body = theme.text.secondary;
  const heading = theme.text.primary;

  return (
    <Stack gap={20}>
      <H1>Task progress error source</H1>
      <Text tone="secondary">
        traceId <Code>6ec5175af7ae31be0df871290745f5fa</Code> · spanId{" "}
        <Code>58cb78822fe507db</Code> · taskProgressId{" "}
        <Code>6a1290b4901ebb2538c695ad</Code>
      </Text>

      <Grid columns={3} gap={16}>
        <Stat value="0" label="Exact trace hits in retained logs" tone="warning" />
        <Stat value="1" label="Matching app service" tone="info" />
        <Stat value="3" label="Strong lifecycle clues" tone="info" />
      </Grid>

      <Callout tone="warning" title="Best pinpoint from available logs">
        <Text>
          The supplied traceId does not appear in the retained logs, so the exact exception line
          is not recoverable from trace search. The strongest source pointer is the
          <Code>schoolai-service</Code> task-progress path around <Code>getJourney</Code>, where
          the logs show <Code>taskProgress fetched</Code>, <Code>startJourney invoked</Code>, and
          <Code>journeyId already set</Code>.
        </Text>
      </Callout>

      <Divider />

      <H2>Evidence chain</H2>
      <Card>
        <CardBody style={{ padding: 0 }}>
          <svg
            viewBox="0 0 1280 360"
            role="img"
            aria-label="Evidence chain showing the task progress source path"
            style={{ width: "100%", height: 360, display: "block" }}
          >
            <defs>
              <marker
                id="arrow"
                markerWidth="12"
                markerHeight="12"
                refX="10"
                refY="6"
                orient="auto"
                markerUnits="strokeWidth"
              >
                <path d="M0,0 L12,6 L0,12 z" fill={sourceStroke} />
              </marker>
            </defs>

            <rect x="24" y="84" width="220" height="148" rx="14" fill={nodeFill} stroke={nodeStroke} />
            <rect x="280" y="84" width="240" height="148" rx="14" fill={mutedFill} stroke={mutedStroke} strokeDasharray="6 4" />
            <rect x="556" y="84" width="260" height="148" rx="14" fill={sourceFill} stroke={sourceStroke} strokeWidth="2" />
            <rect x="852" y="84" width="180" height="148" rx="14" fill={nodeFill} stroke={nodeStroke} />
            <rect x="1072" y="84" width="184" height="148" rx="14" fill={mutedFill} stroke={mutedStroke} strokeDasharray="6 4" />

            <path d="M244 158 H280" stroke={sourceStroke} strokeWidth="3" markerEnd="url(#arrow)" />
            <path d="M520 158 H556" stroke={sourceStroke} strokeWidth="3" markerEnd="url(#arrow)" />
            <path d="M816 158 H852" stroke={sourceStroke} strokeWidth="3" markerEnd="url(#arrow)" />
            <path d="M1032 158 H1072" stroke={sourceStroke} strokeWidth="3" markerEnd="url(#arrow)" />

            <text x="40" y="116" fill={heading} fontSize="18" fontWeight="600">
              Supplied incident payload
            </text>
            <text x="40" y="144" fill={body} fontSize="13">
              traceId, spanId, taskProgressId, callerTypeName
            </text>
            <text x="40" y="166" fill={body} fontSize="13">
              target method: getJourney
            </text>
            <text x="40" y="188" fill={body} fontSize="13">
              timestamp: 2026-05-24T05:46:28.677Z
            </text>

            <text x="296" y="116" fill={heading} fontSize="18" fontWeight="600">
              Trace search result
            </text>
            <text x="296" y="144" fill={body} fontSize="13">
              no exact trace hit in retained logs
            </text>
            <text x="296" y="166" fill={body} fontSize="13">
              exact stack frame not directly retrievable
            </text>
            <text x="296" y="188" fill={body} fontSize="13">
              this node explains the evidence gap
            </text>

            <text x="572" y="116" fill={heading} fontSize="18" fontWeight="600">
              Best source pointer
            </text>
            <text x="572" y="144" fill={body} fontSize="13">
              schoolai-service
            </text>
            <text x="572" y="166" fill={body} fontSize="13">
              task-progress path around getJourney
            </text>
            <text x="572" y="188" fill={body} fontSize="13">
              taskProgress fetched / startJourney invoked
            </text>

            <text x="868" y="116" fill={heading} fontSize="18" fontWeight="600">
              Strongest state clue
            </text>
            <text x="868" y="144" fill={body} fontSize="13">
              journeyId already set
            </text>
            <text x="868" y="166" fill={body} fontSize="13">
              same service, same lifecycle
            </text>
            <text x="868" y="188" fill={body} fontSize="13">
              most specific retained signal
            </text>

            <text x="1088" y="116" fill={heading} fontSize="18" fontWeight="600">
              Missing from logs
            </text>
            <text x="1088" y="144" fill={body} fontSize="13">
              exact exception line
            </text>
            <text x="1088" y="166" fill={body} fontSize="13">
              not present in retention
            </text>
            <text x="1088" y="188" fill={body} fontSize="13">
              cannot name a deeper stack frame
            </text>
          </svg>
        </CardBody>
      </Card>

      <Divider />

      <H2>Evidence snapshot</H2>
      <Table
        headers={["Signal", "Observed result", "Why it matters"]}
        rows={[
          [
            <Code>6ec5175af7ae31be0df871290745f5fa</Code>,
            "0 matches in trace search across the retained window.",
            "The exact request trace is not available, so the exception cannot be quoted directly.",
          ],
          [
            "task-progress / getJourney",
            "Only exact keyword hits landed in schoolai-service.",
            "This narrows the source to the task-progress journey path.",
          ],
          [
            "taskProgress fetched",
            "Seen together with startJourney invoked.",
            "This is the closest app-side execution point to the reported error.",
          ],
          [
            "journeyId already set",
            "Repeated in the same service lifecycle.",
            "This is the most specific retained state clue and the best pinpointed source area.",
          ],
        ]}
        rowTone={["warning", "info", "info", "warning"]}
      />
    </Stack>
  );
}
