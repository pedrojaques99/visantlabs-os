/**
 * ReactFlow `nodeTypes` map, keyed by the registry (`nodeRegistry.ts`).
 * `Record<CanvasNodeType, …>`: a registry entry without a component (or a
 * component without an entry) fails tsc. Legacy types stay here so saved
 * projects keep rendering even though menus no longer offer them.
 */
import type { ComponentType } from 'react';
import type { CanvasNodeType } from './nodeRegistry';
import { ImageNode } from '../reactflow/ImageNode';
import { MergeNode } from '../reactflow/MergeNode';
import { UpscaleNode } from '../reactflow/UpscaleNode';
import { UpscaleBicubicNode } from '../reactflow/UpscaleBicubicNode';
import { MockupNode } from '../reactflow/MockupNode';
import { AngleNode } from '../reactflow/AngleNode';
import { TextureNode } from '../reactflow/TextureNode';
import { AmbienceNode } from '../reactflow/AmbienceNode';
import { LuminanceNode } from '../reactflow/LuminanceNode';
import { ShaderNode } from '../reactflow/ShaderNode';
import { PromptNode } from '../reactflow/PromptNode';
import { OutputNode } from '../reactflow/OutputNode';
import { BrandNode } from '../reactflow/BrandNode';
import { PDFNode } from '../reactflow/PDFNode';
import { StrategyNode } from '../reactflow/StrategyNode';
import { BrandCore } from '../reactflow/BrandCore';
import { VideoNode } from '../reactflow/VideoNode';
import { VideoInputNode } from '../reactflow/VideoInputNode';
import { ColorExtractorNode } from '../reactflow/ColorExtractorNode';
import { TextNode } from '../reactflow/TextNode';
import { ChatNode } from '../reactflow/ChatNode';
import { DirectorNode } from '../reactflow/DirectorNode';
import { NodeBuilderNode } from '../reactflow/NodeBuilderNode';
import { CustomNode } from '../reactflow/CustomNode';
import { VariablesNode } from '../reactflow/VariablesNode';
import { DataNode } from '../reactflow/DataNode';
import { BatchRunnerNode } from '../reactflow/BatchRunnerNode';
import { BrandBatchNode } from '../reactflow/BrandBatchNode';
import { TextureFilterNode } from '../reactflow/TextureFilterNode';
import { Studio3DNode } from '../reactflow/Studio3DNode';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const nodeTypes: Record<CanvasNodeType, ComponentType<any>> = {
  image: ImageNode,
  merge: MergeNode,
  logo: ImageNode,
  upscale: UpscaleNode,
  upscaleBicubic: UpscaleBicubicNode,
  mockup: MockupNode,
  angle: AngleNode,
  texture: TextureNode,
  ambience: AmbienceNode,
  luminance: LuminanceNode,
  shader: ShaderNode,
  prompt: PromptNode,
  output: OutputNode,
  brand: BrandNode,
  pdf: PDFNode,
  strategy: StrategyNode,
  brandCore: BrandCore,
  video: VideoNode,
  videoInput: VideoInputNode,
  colorExtractor: ColorExtractorNode,
  text: TextNode,
  chat: ChatNode,
  director: DirectorNode,
  nodeBuilder: NodeBuilderNode,
  custom: CustomNode,
  variables: VariablesNode,
  data: DataNode,
  batchRunner: BatchRunnerNode,
  brandBatch: BrandBatchNode,
  textureFilter: TextureFilterNode,
  studio3d: Studio3DNode,
};
