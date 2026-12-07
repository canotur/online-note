'use strict';

const eejs = require('ep_etherpad-lite/node/eejs/');

exports.eejsBlock_editbarMenuLeft = (hookName, args, cb) => {
  args.content += eejs.require('ep_technical_notepad/templates/editbarButtons.ejs');
  return cb();
};

exports.eejsBlock_afterEditbar = (hookName, args, cb) => {
  args.content += eejs.require('ep_technical_notepad/templates/previewPanel.ejs');
  return cb();
};

exports.eejsBlock_styles = (hookName, args, cb) => {
  args.content += '<link rel="stylesheet" href="../static/plugins/ep_technical_notepad/static/css/index.css?v=0.2.0">';
  return cb();
};

exports.eejsBlock_scripts = (hookName, args, cb) => {
  args.content += `
    <script src="../static/plugins/ep_technical_notepad/static/js/vendor/marked.min.js?v=0.2.0"></script>
    <script src="../static/plugins/ep_technical_notepad/static/js/vendor/mermaid.min.js?v=0.2.0"></script>
    <script src="../static/plugins/ep_technical_notepad/static/js/vendor/beautify.min.js?v=0.2.0"></script>
    <script src="../static/plugins/ep_technical_notepad/static/js/vendor/highlight.min.js?v=0.2.0"></script>
    <script src="../static/plugins/ep_technical_notepad/static/js/vendor/hljs-http.min.js?v=0.2.0"></script>
    <script src="../static/plugins/ep_technical_notepad/static/js/vendor/hljs-dockerfile.min.js?v=0.2.0"></script>
    <script src="../static/plugins/ep_technical_notepad/static/js/vendor/hljs-properties.min.js?v=0.2.0"></script>
    <script src="../static/plugins/ep_technical_notepad/static/js/vendor/hljs-nginx.min.js?v=0.2.0"></script>
    <script src="../static/plugins/ep_technical_notepad/static/js/highlighter.js?v=0.2.0"></script>
    <script src="../static/plugins/ep_technical_notepad/static/js/formatters.js?v=0.2.0"></script>
  `;
  return cb();
};
