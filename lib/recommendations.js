/**
 * Hardware-based recommendation engine
 * Generates personalized recommendations based on user's hardware profile
 */

/**
 * Generates recommendations based on hardware profile and workflow parameters
 * @param {Object} hardwareProfile - User's hardware profile
 * @param {Object} extractedParams - Extracted workflow parameters
 * @param {string} modelType - Model type (sdxl, flux_dev)
 * @returns {Object|null} Recommendation object or null
 */
function generateRecommendation(hardwareProfile, extractedParams, modelType) {
  if (!hardwareProfile) {
    return null;
  }

  const warnings = [];
  const suggestions = [];
  let adjustedParams = null;

  const vram = parseInt(hardwareProfile.vram || hardwareProfile.gpu_vram, 10) || 0;
  const gpuModel = hardwareProfile.gpu_model || '';
  const ram = parseInt(hardwareProfile.ram, 10) || 0;

  // VRAM-based warnings and adjustments
  if (vram < 8) {
    warnings.push('Your GPU has less than 8GB VRAM. Large models may run slowly or fail.');
    suggestions.push('Consider using smaller resolutions (512x512 or less)');
    suggestions.push('Reduce batch size to 1');
    
    if (extractedParams.width > 512 || extractedParams.height > 512) {
      adjustedParams = {
        ...extractedParams,
        width: 512,
        height: 512,
        steps: Math.min(extractedParams.steps, 20)
      };
    }
  } else if (vram < 12) {
    suggestions.push('8-12GB VRAM is suitable for most workflows');
    if (extractedParams.width > 768 || extractedParams.height > 768) {
      suggestions.push('Consider 768x768 for optimal performance with your VRAM');
    }
  }

  // RAM warnings
  if (ram < 16) {
    warnings.push('Less than 16GB RAM may cause system slowdowns during generation');
    suggestions.push('Close other applications while generating');
  }

  // Model-specific recommendations
  if (modelType === 'flux_dev' && vram < 12) {
    warnings.push('Flux models require significant VRAM. Consider using SDXL instead for faster results.');
    suggestions.push('Use FP8 or quantized models to reduce VRAM usage');
  }

  // Steps optimization
  if (extractedParams.steps > 30) {
    suggestions.push(`Current steps: ${extractedParams.steps}. Consider 20-25 steps for faster generation with minimal quality loss.`);
  }

  // Resolution warnings
  const totalPixels = (extractedParams.width || 1024) * (extractedParams.height || 1024);
  if (totalPixels > 1048576) { // > 1024x1024
    if (vram < 16) {
      warnings.push('High resolution requires significant VRAM. Ensure you have enough memory.');
    }
  }

  // CFG Scale recommendations
  if (extractedParams.cfg_scale > 10) {
    suggestions.push('High CFG scale may cause artifacts. Consider 7-9 for better balance.');
  } else if (extractedParams.cfg_scale < 5) {
    suggestions.push('Low CFG scale may result in less adherence to prompt.');
  }

  // Build recommendation object
  if (warnings.length === 0 && suggestions.length === 0) {
    return {
      summary: `Your ${gpuModel || 'hardware'} looks great for this workflow! No adjustments needed.`,
      warnings: [],
      suggested_adjustments: null
    };
  }

  return {
    summary: generateSummary(warnings, suggestions, hardwareProfile),
    warnings: warnings.length > 0 ? warnings : undefined,
    suggested_adjustments: adjustedParams ? {
      reason: `Optimized for your ${vram}GB VRAM configuration`,
      params: adjustedParams
    } : suggestions.length > 0 ? {
      reason: suggestions.join('. ')
    } : undefined
  };
}

function generateSummary(warnings, suggestions, hardwareProfile) {
  const vram = hardwareProfile.vram || hardwareProfile.gpu_vram || 'Unknown';
  const gpuModel = hardwareProfile.gpu_model || 'GPU';
  
  if (warnings.length > 0) {
    return `Based on your ${gpuModel} (${vram}GB VRAM), we've detected some potential issues with this workflow.`;
  }
  
  if (suggestions.length > 0) {
    return `Your ${gpuModel} can run this workflow. Here are some optimization tips.`;
  }
  
  return `Your ${gpuModel} is well-suited for this workflow!`;
}

module.exports = {
  generateRecommendation
};
