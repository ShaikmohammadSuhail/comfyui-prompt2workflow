/**
 * Process ComfyUI workflow JSON files and inject placeholder tokens.
 * Generates SQL INSERT statements for the workflow_templates table.
 *
 * Usage: node scripts/process-templates.js
 */

const fs = require('fs');
const path = require('path');

const WORKFLOWS_DIR = path.join(__dirname, '..', 'Comfyui_workflows');
const OUTPUT_FILE = path.join(__dirname, '..', 'supabase', 'migrations', '002_seed_templates.sql');

// Template definitions: file → metadata + placeholder mapping
const TEMPLATES = [
  {
    file: 'SDXL_txt2img.json',
    name: 'SDXL Text-to-Image',
    model_type: 'sdxl',
    description: 'Basic SDXL text-to-image workflow. Simple and fast.',
    process: (wf) => {
      // Node 3 = positive prompt (CLIPTextEncode)
      findNode(wf, 3).widgets_values[0] = '{{positive_prompt}}';
      // Node 2 = negative prompt (CLIPTextEncode)
      findNode(wf, 2).widgets_values[0] = '{{negative_prompt}}';
      // Node 7 = KSampler [seed, control, steps, cfg, sampler, scheduler, denoise]
      const ks = findNode(wf, 7);
      ks.widgets_values[0] = '{{seed}}';
      ks.widgets_values[2] = '{{steps}}';
      ks.widgets_values[3] = '{{cfg_scale}}';
      ks.widgets_values[4] = '{{sampler}}';
      ks.widgets_values[5] = '{{scheduler}}';
    }
  },
  {
    file: 'ComfyUI_Workflow_SDXL.json',
    name: 'SDXL Base + Refiner with Upscale',
    model_type: 'sdxl',
    description: 'Advanced SDXL workflow with base model, refiner pass, and 4x upscaling.',
    process: (wf) => {
      // Positive prompt sources
      findNode(wf, 15).widgets_values[0] = '{{positive_prompt}}';  // Positive Prompt (CLIP_G)
      findNode(wf, 174).widgets_values[0] = '{{positive_prompt}}'; // Positive BASE (CLIP_L)
      findNode(wf, 177).widgets_values[0] = '{{positive_prompt}}'; // Positive REFINER
      // Negative prompt sources
      findNode(wf, 16).widgets_values[0] = '{{negative_prompt}}';  // Negative Prompt (CLIP_G)
      findNode(wf, 175).widgets_values[0] = '{{negative_prompt}}'; // Negative BASE (CLIP_L)
      findNode(wf, 176).widgets_values[0] = '{{negative_prompt}}'; // Negative REFINER
      // CLIPTextEncodeSDXL POS (node 50) - hardcoded strings in widgets
      const pos = findNode(wf, 50);
      pos.widgets_values[6] = '{{positive_prompt}}';
      pos.widgets_values[7] = '{{positive_prompt}}';
      // CLIPTextEncodeSDXL NEG (node 65)
      const neg = findNode(wf, 65);
      neg.widgets_values[6] = '{{negative_prompt}}';
      neg.widgets_values[7] = '{{negative_prompt}}';
      // CLIPTextEncodeSDXLRefiner POS (node 70)
      findNode(wf, 70).widgets_values[3] = '{{positive_prompt}}';
      // CLIPTextEncodeSDXLRefiner NEG (node 71)
      findNode(wf, 71).widgets_values[3] = '{{negative_prompt}}';
      // Steps (node 152)
      findNode(wf, 152).widgets_values[0] = '{{steps}}';
      // Seed (node 159)
      findNode(wf, 159).widgets_values[0] = '{{seed}}';
      // CFG Scale (node 160)
      findNode(wf, 160).widgets_values[0] = '{{cfg_scale}}';
      // KSamplerAdvanced BASE (node 139) - sampler & scheduler
      const ksBase = findNode(wf, 139);
      ksBase.widgets_values[5] = '{{sampler}}';
      ksBase.widgets_values[6] = '{{scheduler}}';
      // KSamplerAdvanced REFINER (node 142)
      const ksRef = findNode(wf, 142);
      ksRef.widgets_values[5] = '{{sampler}}';
      ksRef.widgets_values[6] = '{{scheduler}}';
    }
  },
  {
    file: 'flux1_dev_tex2img.json',
    name: 'Flux 1 Dev Text-to-Image',
    model_type: 'flux_dev',
    description: 'Flux 1 Dev text-to-image workflow with dual CLIP encoding.',
    process: (wf) => {
      // Node 41 = CLIPTextEncodeFlux [clip_l, t5xxl, guidance]
      const clip = findNode(wf, 41);
      clip.widgets_values[0] = '{{positive_prompt}}';
      clip.widgets_values[1] = '{{positive_prompt}}';
      clip.widgets_values[2] = '{{cfg_scale}}'; // Flux guidance
      // Node 31 = KSampler [seed, control, steps, cfg, sampler, scheduler, denoise]
      const ks = findNode(wf, 31);
      ks.widgets_values[0] = '{{seed}}';
      ks.widgets_values[2] = '{{steps}}';
      // KSampler cfg stays at 1 for Flux (guidance is in CLIPTextEncodeFlux)
      ks.widgets_values[4] = '{{sampler}}';
      ks.widgets_values[5] = '{{scheduler}}';
    }
  },
  {
    file: 'sdxl_controlnet_canny.json',
    name: 'SDXL ControlNet Canny',
    model_type: 'sdxl',
    description: 'SDXL with Canny edge detection ControlNet for structure-guided generation.',
    process: (wf) => {
      findNode(wf, 6).widgets_values[0] = '{{positive_prompt}}';
      findNode(wf, 7).widgets_values[0] = '{{negative_prompt}}';
      const ks = findNode(wf, 3);
      ks.widgets_values[0] = '{{seed}}';
      ks.widgets_values[2] = '{{steps}}';
      ks.widgets_values[3] = '{{cfg_scale}}';
      ks.widgets_values[4] = '{{sampler}}';
      ks.widgets_values[5] = '{{scheduler}}';
    }
  },
  {
    file: 'sdxl_controlnet_depth.json',
    name: 'SDXL ControlNet Depth',
    model_type: 'sdxl',
    description: 'SDXL with depth map ControlNet for depth-guided generation.',
    process: (wf) => {
      findNode(wf, 6).widgets_values[0] = '{{positive_prompt}}';
      findNode(wf, 7).widgets_values[0] = '{{negative_prompt}}';
      const ks = findNode(wf, 3);
      ks.widgets_values[0] = '{{seed}}';
      ks.widgets_values[2] = '{{steps}}';
      ks.widgets_values[3] = '{{cfg_scale}}';
      ks.widgets_values[4] = '{{sampler}}';
      ks.widgets_values[5] = '{{scheduler}}';
    }
  },
  {
    file: 'sdxl_controlnet_openpose.json',
    name: 'SDXL ControlNet OpenPose',
    model_type: 'sdxl',
    description: 'SDXL with OpenPose skeleton ControlNet for pose-guided generation.',
    process: (wf) => {
      findNode(wf, 6).widgets_values[0] = '{{positive_prompt}}';
      findNode(wf, 7).widgets_values[0] = '{{negative_prompt}}';
      const ks = findNode(wf, 3);
      ks.widgets_values[0] = '{{seed}}';
      ks.widgets_values[2] = '{{steps}}';
      ks.widgets_values[3] = '{{cfg_scale}}';
      ks.widgets_values[4] = '{{sampler}}';
      ks.widgets_values[5] = '{{scheduler}}';
    }
  },
  {
    file: 'Flux_Canny.json',
    name: 'Flux 1 Dev ControlNet Canny',
    model_type: 'flux_dev',
    description: 'Flux 1 Dev with Canny edge ControlNet for structure-guided generation.',
    process: (wf) => {
      findNode(wf, 23).widgets_values[0] = '{{positive_prompt}}';
      findNode(wf, 7).widgets_values[0] = '{{negative_prompt}}';
      findNode(wf, 26).widgets_values[0] = '{{cfg_scale}}'; // FluxGuidance
      const ks = findNode(wf, 3);
      ks.widgets_values[0] = '{{seed}}';
      ks.widgets_values[2] = '{{steps}}';
      ks.widgets_values[4] = '{{sampler}}';
      ks.widgets_values[5] = '{{scheduler}}';
    }
  },
  {
    file: 'Flux_Depth.json',
    name: 'Flux 1 Dev ControlNet Depth',
    model_type: 'flux_dev',
    description: 'Flux 1 Dev with depth map ControlNet for depth-guided generation.',
    process: (wf) => {
      findNode(wf, 23).widgets_values[0] = '{{positive_prompt}}';
      findNode(wf, 7).widgets_values[0] = '{{negative_prompt}}';
      findNode(wf, 26).widgets_values[0] = '{{cfg_scale}}'; // FluxGuidance
      const ks = findNode(wf, 3);
      ks.widgets_values[0] = '{{seed}}';
      ks.widgets_values[2] = '{{steps}}';
      ks.widgets_values[4] = '{{sampler}}';
      ks.widgets_values[5] = '{{scheduler}}';
    }
  },
  {
    file: 'Flux_Fill_Inpaint.json',
    name: 'Flux 1 Dev Fill Inpaint',
    model_type: 'flux_dev',
    description: 'Flux 1 Dev inpainting workflow. Upload masked image to fill selected regions.',
    process: (wf) => {
      findNode(wf, 23).widgets_values[0] = '{{positive_prompt}}';
      findNode(wf, 7).widgets_values[0] = '{{negative_prompt}}';
      findNode(wf, 26).widgets_values[0] = '{{cfg_scale}}'; // FluxGuidance
      const ks = findNode(wf, 3);
      ks.widgets_values[0] = '{{seed}}';
      ks.widgets_values[2] = '{{steps}}';
      ks.widgets_values[4] = '{{sampler}}';
      ks.widgets_values[5] = '{{scheduler}}';
    }
  },
  {
    file: 'Flux_Fill_Outpaint.json',
    name: 'Flux 1 Dev Fill Outpaint',
    model_type: 'flux_dev',
    description: 'Flux 1 Dev outpainting workflow. Extends image beyond its borders.',
    process: (wf) => {
      findNode(wf, 23).widgets_values[0] = '{{positive_prompt}}';
      findNode(wf, 7).widgets_values[0] = '{{negative_prompt}}';
      findNode(wf, 26).widgets_values[0] = '{{cfg_scale}}'; // FluxGuidance
      const ks = findNode(wf, 3);
      ks.widgets_values[0] = '{{seed}}';
      ks.widgets_values[2] = '{{steps}}';
      ks.widgets_values[4] = '{{sampler}}';
      ks.widgets_values[5] = '{{scheduler}}';
    }
  },
  {
    file: 'Flux_Redux_One_Image.json',
    name: 'Flux 1 Dev Redux Style Transfer',
    model_type: 'flux_dev',
    description: 'Flux 1 Dev Redux style transfer. Generates new images in the style of a reference image.',
    process: (wf) => {
      findNode(wf, 6).widgets_values[0] = '{{positive_prompt}}';
      findNode(wf, 7).widgets_values[0] = '{{negative_prompt}}';
      findNode(wf, 11).widgets_values[0] = '{{cfg_scale}}'; // FluxGuidance
      const ks = findNode(wf, 3);
      ks.widgets_values[0] = '{{seed}}';
      ks.widgets_values[2] = '{{steps}}';
      ks.widgets_values[4] = '{{sampler}}';
      ks.widgets_values[5] = '{{scheduler}}';
    }
  }
];

function findNode(wf, id) {
  const node = wf.nodes.find(n => n.id === id);
  if (!node) throw new Error(`Node ${id} not found in workflow`);
  return node;
}

function escapeSQL(str) {
  return str.replace(/'/g, "''");
}

function main() {
  let sql = '-- Seed workflow templates\n';
  sql += '-- Auto-generated by process-templates.js\n';
  sql += '-- Run this in Supabase SQL Editor after 001_initial_schema.sql\n\n';

  let successCount = 0;

  for (const tmpl of TEMPLATES) {
    const filePath = path.join(WORKFLOWS_DIR, tmpl.file);

    if (!fs.existsSync(filePath)) {
      console.warn(`SKIP: ${tmpl.file} not found`);
      continue;
    }

    const raw = fs.readFileSync(filePath, 'utf-8');
    const wf = JSON.parse(raw);

    // Apply placeholder replacements
    tmpl.process(wf);

    // Verify the JSON is still valid after modifications
    const jsonStr = JSON.stringify(wf);
    JSON.parse(jsonStr); // will throw if invalid

    // Verify {{positive_prompt}} exists
    if (!jsonStr.includes('{{positive_prompt}}')) {
      console.warn(`WARNING: ${tmpl.file} - no {{positive_prompt}} found after processing`);
    }

    // Generate SQL INSERT
    sql += `-- ${tmpl.name} (${tmpl.file})\n`;
    sql += `INSERT INTO workflow_templates (name, model_type, description, template_json)\n`;
    sql += `VALUES (\n`;
    sql += `  '${escapeSQL(tmpl.name)}',\n`;
    sql += `  '${tmpl.model_type}',\n`;
    sql += `  '${escapeSQL(tmpl.description)}',\n`;
    sql += `  '${escapeSQL(jsonStr)}'::jsonb\n`;
    sql += `);\n\n`;

    successCount++;
    console.log(`OK: ${tmpl.file} → ${tmpl.name}`);
  }

  // Write SQL file
  fs.writeFileSync(OUTPUT_FILE, sql, 'utf-8');
  console.log(`\nGenerated ${OUTPUT_FILE}`);
  console.log(`${successCount}/${TEMPLATES.length} templates processed successfully`);
}

main();
