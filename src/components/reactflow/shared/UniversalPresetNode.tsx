import React from 'react';
import { createGenericPresetNode } from './GenericPresetNode';
import type { PresetGenerateActions } from '@/components/canvas/CanvasActionsContext';
import type { LucideIcon } from '@/lib/ui/icons';
import type { NodeProps, Node } from '@xyflow/react';

interface UniversalPresetNodeConfig {
  /** Registry key (sizes, default title) and the actions namespace. */
  nodeType: 'angle' | 'texture' | 'ambience' | 'luminance';
  icon: LucideIcon;
  title: string;
  defaultPresetId: string;
  getAllPresets: () => any[];
  getPreset: (id: any) => any;
  PresetModal: React.ComponentType<any>;
  communityPresetType: string;
  translationKeys: {
    title: string;
    selectPreset: string;
    inputImage: string;
    connectImageNode: string;
    generateButton: string;
    generating: string;
    result: string;
  };
  nodeName: string;
}

export function createUniversalPresetNode<TNodeData extends Record<string, any>>(
  config: UniversalPresetNodeConfig
) {
  return createGenericPresetNode<string, TNodeData>({
    nodeType: config.nodeType,
    icon: config.icon,
    title: config.title,
    defaultPresetId: config.defaultPresetId,
    getAllPresets: config.getAllPresets,
    getPreset: config.getPreset,
    PresetModal: config.PresetModal,
    getSelectedPreset: (data) => data.selectedPreset,
    getIsLoading: (data) => data.isLoading,
    getResultImageUrl: (data) => data.resultImageUrl,
    getResultImageBase64: (data) => data.resultImageBase64,
    getConnectedImage: (data) => data.connectedImage,
    getActions: (actions) =>
      actions[config.nodeType] as unknown as Partial<PresetGenerateActions<TNodeData>>,
    translationKeys: config.translationKeys,
    nodeName: config.nodeName,
  });
}
