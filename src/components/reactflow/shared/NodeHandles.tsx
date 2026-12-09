import { Position } from '@xyflow/react';
import { LabeledHandle, type HandleType } from './LabeledHandle';

interface NodeHandlesProps {
  handleType?: HandleType;
  /** Labels shown on hover (optional). */
  inputLabel?: string;
  outputLabel?: string;
}

/** Default in/out pair (left target, right source), drawn by the one handle component. */
export const NodeHandles = ({
  handleType = 'image',
  inputLabel,
  outputLabel,
}: NodeHandlesProps) => {
  return (
    <>
      <LabeledHandle
        type="target"
        position={Position.Left}
        handleType={handleType}
        label={inputLabel}
      />
      <LabeledHandle
        type="source"
        position={Position.Right}
        handleType={handleType}
        label={outputLabel}
      />
    </>
  );
};
