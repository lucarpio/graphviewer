import { describe, expect, it } from 'vitest';
import {
  getVisibleSelections,
  parseGraphQLDocument,
  selectionMatchesSearch,
} from '../parseGraphQL';

describe('parseGraphQLDocument', () => {
  it('parses operation variables, nested fields, arguments, and __typename', () => {
    const query = `
      query ThesisTrackingDetail($requestId: Float!, $procedureId: [Int!] = [1, 2]) {
        thesisTrackingDetail(requestId: $requestId, procedureId: $procedureId) {
          requestId
          steps {
            id
            subSteps {
              id
              __typename
            }
            __typename
          }
        }
      }
    `;

    const doc = parseGraphQLDocument(query);
    expect(doc).not.toBeNull();
    expect(doc?.definitions).toHaveLength(1);

    const op = doc!.definitions[0];
    expect(op.kind).toBe('operation');
    expect(op.operationType).toBe('query');
    expect(op.name).toBe('ThesisTrackingDetail');
    expect(op.variables).toEqual([
      { name: '$requestId', type: 'Float!', defaultValue: undefined },
      { name: '$procedureId', type: '[Int!]', defaultValue: '[1, 2]' },
    ]);

    expect(op.selections).toHaveLength(1);
    const rootField = op.selections[0];
    expect(rootField.name).toBe('thesisTrackingDetail');
    expect(rootField.arguments).toEqual([
      { name: 'requestId', value: '$requestId' },
      { name: 'procedureId', value: '$procedureId' },
    ]);

    const stepsField = rootField.selections[1];
    expect(stepsField.name).toBe('steps');
    expect(getVisibleSelections(stepsField.selections, false)).toHaveLength(3);
    expect(getVisibleSelections(stepsField.selections, true)).toHaveLength(2);
  });

  it('parses aliases, inline fragments, fragment spreads, and fragment definitions', () => {
    const query = `
      query GetItem {
        mainItem: item(id: "123") @include(if: true) {
          ...ItemFields
          ... on SpecialItem {
            specialCode
          }
        }
      }

      fragment ItemFields on Item {
        id
        title
      }
    `;

    const doc = parseGraphQLDocument(query);
    expect(doc?.definitions).toHaveLength(2);

    const mainField = doc!.definitions[0].selections[0];
    expect(mainField.alias).toBe('mainItem');
    expect(mainField.name).toBe('item');
    expect(mainField.directives).toEqual(['@include(if: true)']);
    expect(mainField.selections[0]).toMatchObject({ kind: 'fragmentSpread', name: 'ItemFields' });
    expect(mainField.selections[1]).toMatchObject({ kind: 'inlineFragment', name: 'SpecialItem' });

    const frag = doc!.definitions[1];
    expect(frag.kind).toBe('fragment');
    expect(frag.name).toBe('ItemFields');
    expect(frag.typeCondition).toBe('Item');
    expect(frag.selections.map((s) => s.name)).toEqual(['id', 'title']);
  });

  it('matches nested fields when searching and respects hideTypename', () => {
    const doc = parseGraphQLDocument(`
      query Test {
        steps {
          subSteps {
            isCurrent
            __typename
          }
        }
      }
    `);

    const steps = doc!.definitions[0].selections[0];
    expect(selectionMatchesSearch(steps, 'iscurrent', true)).toBe(true);
    expect(selectionMatchesSearch(steps, '__typename', true)).toBe(false);
    expect(selectionMatchesSearch(steps, '__typename', false)).toBe(true);
    expect(selectionMatchesSearch(steps, 'missingField', false)).toBe(false);
  });
});
