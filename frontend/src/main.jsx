import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { localizeValidation } from './utils/validation.js'

// Guard React DOM mutations when browser auto-translate or extensions wrap Text nodes in <font> tags.
if (typeof Node === 'function' && Node.prototype) {
  const originalRemoveChild = Node.prototype.removeChild;
  Node.prototype.removeChild = function (child) {
    if (child && child.parentNode !== this) {
      if (this.contains(child)) {
        let wrapper = child.parentNode;
        while (wrapper && wrapper.parentNode !== this) {
          wrapper = wrapper.parentNode;
        }
        if (wrapper && wrapper.tagName === 'FONT' && !wrapper.querySelector(':not(font)')) {
          return originalRemoveChild.call(this, wrapper);
        }
      }
      return child;
    }
    return originalRemoveChild.apply(this, arguments);
  };

  const originalInsertBefore = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function (newNode, referenceNode) {
    if (referenceNode && referenceNode.parentNode !== this) {
      if (this.contains(referenceNode)) {
        let wrapper = referenceNode.parentNode;
        while (wrapper && wrapper.parentNode !== this) {
          wrapper = wrapper.parentNode;
        }
        if (wrapper && wrapper.parentNode === this) {
          return originalInsertBefore.call(this, newNode, wrapper);
        }
      }
      return originalInsertBefore.call(this, newNode, null);
    }
    return originalInsertBefore.apply(this, arguments);
  };
}

const root = document.getElementById('root')
root.addEventListener('invalid', localizeValidation, true)
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
