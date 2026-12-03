import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { requireUserConfigQuery } from '@/app/lib/userSearchConfig';
import {
  DEFAULT_SEARCH_CONFIG,
  DEFAULT_PIPELINE_VISUALIZER,
  PipelineVisualizerConfig,
  PipelineViewMode,
} from '@/types/configs';

const VALID_VIEW_MODES: PipelineViewMode[] = ['terminal', 'office_2d', 'split'];
const VALID_SPEEDS = new Set([0.5, 1, 2]);

function sanitizeVisualizerConfig(
  incoming: unknown,
  base: PipelineVisualizerConfig = DEFAULT_PIPELINE_VISUALIZER
): PipelineVisualizerConfig {
  const raw = (incoming && typeof incoming === 'object') ? (incoming as Record<string, unknown>) : {};
  const viewMode = VALID_VIEW_MODES.includes(raw.viewMode as PipelineViewMode)
    ? (raw.viewMode as PipelineViewMode)
    : base.viewMode;
  const showSpeechBubbles =
    typeof raw.showSpeechBubbles === 'boolean' ? raw.showSpeechBubbles : base.showSpeechBubbles;
  const showLogTicker =
    typeof raw.showLogTicker === 'boolean' ? raw.showLogTicker : base.showLogTicker;
  const animationSpeed = VALID_SPEEDS.has(Number(raw.animationSpeed))
    ? (Number(raw.animationSpeed) as 0.5 | 1 | 2)
    : base.animationSpeed;
  return { viewMode, showSpeechBubbles, showLogTicker, animationSpeed };
}

export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const db = await getDb();
    if (!db) {
      return NextResponse.json(DEFAULT_SEARCH_CONFIG);
    }

    const { query, errorResponse } = await requireUserConfigQuery(request);
    if (errorResponse) return errorResponse;
    const { userId } = query;

    const coll = db.collection('user_search_configs');
    let doc = await coll.findOne(query);

    if (!doc) {
      // Seed default config for this user in MongoDB
      const newConfig: any = {
        ...DEFAULT_SEARCH_CONFIG,
        userId,
        updatedAt: new Date(),
        createdAt: new Date(),
      };
      const res = await coll.insertOne(newConfig);
      newConfig._id = res.insertedId;
      doc = newConfig;
    }

    return NextResponse.json({
      ...doc,
      pipelineVisualizer: sanitizeVisualizerConfig(doc?.pipelineVisualizer, DEFAULT_PIPELINE_VISUALIZER),
    });
  } catch (error: any) {
    console.error('Error fetching user search config:', error);
    return NextResponse.json({ error: 'Failed to retrieve configuration', details: error?.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: 'Database connection unavailable' }, { status: 503 });
    }

    const { query, errorResponse } = await requireUserConfigQuery(request);
    if (errorResponse) return errorResponse;
    const { userId } = query;
    const body = await request.json();

    const coll = db.collection('user_search_configs');

    const updateFields: any = {
      updatedAt: new Date(),
    };

    if (body.selectedSources) {
      updateFields.selectedSources = body.selectedSources;
    }
    if (typeof body.autoApply === 'boolean') {
      updateFields.autoApply = body.autoApply;
    }
    if (body.pipelineVisualizer && typeof body.pipelineVisualizer === 'object') {
      const existingDoc = await coll.findOne(query, { projection: { pipelineVisualizer: 1 } });
      const currentVis = sanitizeVisualizerConfig(existingDoc?.pipelineVisualizer, DEFAULT_PIPELINE_VISUALIZER);
      updateFields.pipelineVisualizer = sanitizeVisualizerConfig(body.pipelineVisualizer, currentVis);
    }
    if (body.providers) {
      // Deep merge or update providers
      for (const [key, val] of Object.entries(body.providers)) {
        updateFields[`providers.${key}`] = val;
      }
    }

    const result = await coll.findOneAndUpdate(
      query,
      {
        $set: updateFields,
        $setOnInsert: {
          userId,
          createdAt: new Date(),
          ...(!body.selectedSources ? { selectedSources: DEFAULT_SEARCH_CONFIG.selectedSources } : {}),
          ...(typeof body.autoApply !== 'boolean' ? { autoApply: DEFAULT_SEARCH_CONFIG.autoApply } : {}),
          ...(!body.pipelineVisualizer ? { pipelineVisualizer: DEFAULT_PIPELINE_VISUALIZER } : {}),
        }
      },
      { upsert: true, returnDocument: 'after' }
    );

    const updatedDoc = result || (await coll.findOne(query));
    return NextResponse.json({ success: true, config: updatedDoc });
  } catch (error: any) {
    console.error('Error updating user search config:', error);
    return NextResponse.json({ error: 'Failed to save configuration', details: error?.message }, { status: 500 });
  }
}
