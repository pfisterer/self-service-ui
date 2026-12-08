import { describe, it, expect } from 'vitest';
import { llmAutoProjectAsked, withoutLlmAutoProjectParam } from './llm-auto-project-link.js';

describe('the link that asks for the personal LLM project', () => {
    it('is asked for with 1 or true only', () => {
        expect(llmAutoProjectAsked('?llm-auto-project=1')).toBe(true);
        expect(llmAutoProjectAsked('?a=b&llm-auto-project=true')).toBe(true);
        expect(llmAutoProjectAsked('?llm-auto-project=0')).toBe(false);
        expect(llmAutoProjectAsked('')).toBe(false);
    });

    it('is taken out of the address, keeping the rest', () => {
        expect(withoutLlmAutoProjectParam({ pathname: '/', search: '?llm-auto-project=1', hash: '' })).toBe('/');
        expect(withoutLlmAutoProjectParam({ pathname: '/llm/projects', search: '?project=p_1&llm-auto-project=1', hash: '#x' })).toBe('/llm/projects?project=p_1#x');
    });
});
