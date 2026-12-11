// Runs in an isolated world on the verified new-product page.
export function sizeSelection({origin,path,sizes,confirmed}) {
  if (location.origin!==origin || location.pathname!==path || location.search!=='?post_type=product') {
    return {error:'Open the WordPress new-product form through Inspect WordPress editor first.'};
  }
  const controls = document.querySelectorAll('#post #product_attributes select[multiple].attribute_values[data-taxonomy="pa_sizes"], #post #product_attributes select[multiple].attribute_values[data-taxonomy="pa_size"]');
  const control = controls.length===1 ? controls[0] : null;
  if (!control || control.disabled) return {error:'Add the existing Sizes attribute in Product data → Attributes first.'};
  const options = Array.from(control.options).filter(option=>!option.disabled && /^[1-9]\d*$/.test(option.value));
  if (!options.length) return {error:'Click Select all in the Sizes row to load the existing terms, then preview again. Leave Save attributes for after review.'};
  const normalize = value=>value.trim().toLowerCase();
  const matched = [];
  const unmatched = [];
  for (const size of sizes) {
    const matches = options.filter(option=>normalize(option.textContent)===normalize(size));
    if (matches.length===1) matched.push({size,id:matches[0].value});
    else unmatched.push(size);
  }
  const result = {taxonomy:control.dataset.taxonomy,matched,unmatched};
  if (!confirmed) return result;
  if (unmatched.length || JSON.stringify(result)!==JSON.stringify(confirmed)) {
    return {error:'The loaded Sizes terms changed or have unresolved matches. Preview again before applying.'};
  }
  const ids = new Set(matched.map(term=>term.id));
  for (const option of control.options) option.selected = ids.has(option.value);
  control.dispatchEvent(new Event('change',{bubbles:true}));
  return result;
}
