import { speak } from '@wordpress/a11y';
import {
	Button,
	SelectControl,
	TextControl,
	ToggleControl,
} from '@wordpress/components';
import { useRef } from '@wordpress/element';
import { __, _n, sprintf } from '@wordpress/i18n';

import { OPS_WITH_VALUE, opsFor } from '../../shared/conditions';
import { hasOptions, hasValue } from './types';

const controlProps = {
	__nextHasNoMarginBottom: true,
	__next40pxDefaultSize: true,
};

export const MAX_RULES = 20;

// The same checks as Conditions::order() on the server.
const NUMBER = /^-?[0-9]+([.,][0-9]+)?$/;
const DATE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

export const hasConditions = ( item ) =>
	Boolean( item?.conditions?.rules?.length );

const fieldName = ( field ) => field?.label || __( '(no label)', 'formwerk' );

const optionsOf = ( field ) =>
	( field?.options || [] ).filter( ( option ) => option.trim() );

function opLabel( op, type ) {
	switch ( op ) {
		case 'is':
			return __( 'is', 'formwerk' );
		case 'is_not':
			return __( 'is not', 'formwerk' );
		case 'contains':
			return type === 'checkboxes'
				? __( 'has ticked', 'formwerk' )
				: __( 'contains', 'formwerk' );
		case 'filled':
			if ( type === 'consent' ) {
				return __( 'is checked', 'formwerk' );
			}
			return hasOptions( type )
				? __( 'has something chosen', 'formwerk' )
				: __( 'is filled in', 'formwerk' );
		case 'empty':
			if ( type === 'consent' ) {
				return __( 'is not checked', 'formwerk' );
			}
			return hasOptions( type )
				? __( 'has nothing chosen', 'formwerk' )
				: __( 'is empty', 'formwerk' );
		case 'greater':
			if ( type === 'time' ) {
				return __( 'is later than', 'formwerk' );
			}
			return type === 'date'
				? __( 'is after', 'formwerk' )
				: __( 'is greater than', 'formwerk' );
		case 'less':
			if ( type === 'time' ) {
				return __( 'is earlier than', 'formwerk' );
			}
			return type === 'date'
				? __( 'is before', 'formwerk' )
				: __( 'is less than', 'formwerk' );
	}
	return op;
}

// A rule that fits its source: same comparison if allowed, else the first one. The value stays
// only for a field of the same type; a field with options gets its first option.
function fitRule( rule, source, previousType = null ) {
	const ops = opsFor( source?.type );
	const op = ops.includes( rule.op ) ? rule.op : ops[ 0 ] || 'filled';
	const keep = previousType === null || previousType === source?.type;
	let value = OPS_WITH_VALUE.includes( op ) && keep ? rule.value || '' : '';
	if (
		OPS_WITH_VALUE.includes( op ) &&
		hasOptions( source?.type ) &&
		! optionsOf( source ).includes( value )
	) {
		value = optionsOf( source )[ 0 ] || '';
	}
	return { field: source?.id || rule.field, op, value };
}

/**
 * A first rule for a new condition: it looks at the last of the given fields.
 *
 * @param {Object[]} sources Fields the rule may look at.
 * @return {Object} Rule.
 */
function createRule( sources ) {
	const source = sources[ sources.length - 1 ];
	return fitRule( { field: source?.id || '', op: '', value: '' }, source );
}

/**
 * A first rule for a new routing: routings mostly depend on a choice, like “Topic” is
 * “Invoice”, so the first field with options (and its first option) comes first.
 *
 * @param {Object[]} sources Fields the rule may look at.
 * @return {Object} Rule.
 */
export function routeRule( sources ) {
	const choice = sources.find(
		( field ) => hasOptions( field.type ) || field.type === 'consent'
	);
	return choice
		? fitRule( { field: choice.id, op: '', value: '' }, choice )
		: createRule( sources );
}

/**
 * The fields a routing rule may look at: every field with an answer, because the email goes
 * out after the whole form was sent.
 *
 * @param {Object[]} fields Fields in the order of the form.
 * @return {Object[]} Fields.
 */
export function routeSources( fields ) {
	return fields.filter( ( field ) => hasValue( field.type ) );
}

/**
 * The fields a condition may look at: fields with an answer that come before.
 *
 * @param {Object[]}    fields Fields in the order of the form.
 * @param {Object}      target The field the condition belongs to, or null for a step.
 * @param {Object|null} step   For a step: the step and its position, { id, index }; fields of
 *                             earlier steps count.
 * @param {Object[]}    steps  Steps of a form in steps, or null.
 * @return {Object[]} Fields.
 */
export function sourcesFor( fields, target, step = null, steps = null ) {
	if ( step ) {
		const order = Object.fromEntries(
			( steps || [] ).map( ( item, index ) => [ item.id, index ] )
		);
		return fields.filter(
			( field ) =>
				hasValue( field.type ) &&
				( field.type === 'hidden' || order[ field.step ] < step.index )
		);
	}
	// Hidden fields have no condition and are always sent: every rule may look at them.
	const hidden = fields.filter(
		( field ) => field.type === 'hidden' && field.id !== target?.id
	);
	const index = fields.findIndex( ( field ) => field.id === target.id );
	const before = fields
		.slice( 0, Math.max( 0, index ) )
		.filter( ( field ) => hasValue( field.type ) );
	return [
		...before,
		...hidden.filter( ( field ) => ! before.includes( field ) ),
	];
}

/**
 * Says whether a rule can be used, and why not.
 *
 * @param {Object}   rule     Rule.
 * @param {Object[]} sources  Fields the rule may look at.
 * @param {Object[]} fields   All fields.
 * @param {boolean}  forRoute Whether the rule belongs to a routing.
 * @return {{message: string, part: string}|null} Problem and the part it is about ('field' or 'value').
 */
function ruleProblem( rule, sources, fields, forRoute = false ) {
	const source = sources.find( ( field ) => field.id === rule.field );
	if ( ! source ) {
		const exists = fields.some( ( field ) => field.id === rule.field );
		let message = __(
			'This field now comes later. Choose a field that comes before.',
			'formwerk'
		);
		if ( exists && forRoute ) {
			// A routing may look at any field; this one has no answer (any more).
			message = __(
				'This field has no answer to compare. Choose another field.',
				'formwerk'
			);
		}
		return {
			part: 'field',
			message: exists
				? message
				: __(
						'This field was removed. Choose another field, or remove the rule.',
						'formwerk'
				  ),
		};
	}
	if ( ! OPS_WITH_VALUE.includes( rule.op ) ) {
		return null;
	}
	const value = rule.value.trim();
	let message = '';
	if ( value === '' ) {
		message = __( 'Enter the value to compare with.', 'formwerk' );
	} else if (
		hasOptions( source.type ) &&
		! optionsOf( source ).includes( rule.value )
	) {
		message = __(
			'This option no longer exists. Choose one of the current options.',
			'formwerk'
		);
	} else if ( source.type === 'number' && ! NUMBER.test( value ) ) {
		message = __( 'Enter a number, like 18 or 2.5.', 'formwerk' );
	} else if ( source.type === 'date' && ! DATE.test( value ) ) {
		message = __( 'Choose a date.', 'formwerk' );
	} else if ( source.type === 'time' && ! TIME.test( value ) ) {
		message = __( 'Choose a time, like 14:30.', 'formwerk' );
	}
	return message ? { part: 'value', message } : null;
}

/**
 * The first problem of a field's or step's condition, or ''.
 *
 * @param {Object}   item     Field, step or routing with `conditions`.
 * @param {Object[]} sources  Fields its rules may look at.
 * @param {Object[]} fields   All fields.
 * @param {boolean}  forRoute Whether the condition belongs to a routing.
 * @return {string} Problem.
 */
export function conditionProblem( item, sources, fields, forRoute = false ) {
	for ( const rule of item?.conditions?.rules || [] ) {
		const problem = ruleProblem( rule, sources, fields, forRoute );
		if ( problem ) {
			return problem.message;
		}
	}
	return '';
}

/**
 * A condition in a few words, for a collapsed step: “Course” is “Advanced” and 1 more.
 *
 * @param {Object}   condition Condition.
 * @param {Object[]} fields    All fields.
 * @return {string} Summary, or '' without rules.
 */
export function summarize( condition, fields ) {
	const rules = condition?.rules || [];
	if ( ! rules.length ) {
		return '';
	}
	const [ first ] = rules;
	const source = fields.find( ( field ) => field.id === first.field );
	const type = source?.type || 'text';
	/* translators: %s: a field label or a value, in quotation marks. */
	const quote = ( text ) => sprintf( __( '“%s”', 'formwerk' ), text );
	let text = `${ quote( fieldName( source ) ) } ${ opLabel(
		first.op,
		type
	) }`;
	if ( OPS_WITH_VALUE.includes( first.op ) && first.value ) {
		text += ` ${ quote( first.value ) }`;
	}
	if ( rules.length > 1 ) {
		const more =
			condition.mode === 'any'
				? sprintf(
						/* translators: %d: number of further rules. */
						_n(
							'or %d more rule',
							'or %d more rules',
							rules.length - 1,
							'formwerk'
						),
						rules.length - 1
				  )
				: sprintf(
						/* translators: %d: number of further rules. */
						_n(
							'and %d more rule',
							'and %d more rules',
							rules.length - 1,
							'formwerk'
						),
						rules.length - 1
				  );
		text += ` ${ more }`;
	}
	return text;
}

function Rule( {
	id,
	rule,
	number,
	sources,
	fields,
	onChange,
	onRemove,
	removeLabel,
	forRoute = false,
} ) {
	const source = sources.find( ( field ) => field.id === rule.field );
	const known = fields.find( ( field ) => field.id === rule.field );
	const problem = ruleProblem( rule, sources, fields, forRoute );
	const type = source?.type || known?.type || 'text';
	const needsValue = OPS_WITH_VALUE.includes( rule.op );
	const problemId = `${ id }-problem`;
	const invalid = ( part ) =>
		problem?.part === part
			? { 'aria-invalid': 'true', 'aria-describedby': problemId }
			: {};

	const fieldOptions = sources.map( ( field ) => ( {
		value: field.id,
		label: fieldName( field ),
	} ) );
	if ( ! source ) {
		let label = __( '(removed field)', 'formwerk' );
		if ( known && forRoute ) {
			label = sprintf(
				/* translators: %s: field label. */
				__( '%s (no answer)', 'formwerk' ),
				fieldName( known )
			);
		} else if ( known ) {
			label = sprintf(
				/* translators: %s: field label. */
				__( '%s (comes later)', 'formwerk' ),
				fieldName( known )
			);
		}
		fieldOptions.unshift( { value: rule.field, label } );
	}

	let valueControl = null;
	if ( needsValue && hasOptions( type ) ) {
		const options = optionsOf( source || known );
		const choices = options.map( ( option ) => ( {
			value: option,
			label: option,
		} ) );
		if ( ! options.includes( rule.value ) ) {
			choices.unshift( {
				value: rule.value,
				label: rule.value
					? sprintf(
							/* translators: %s: an option that was renamed or removed. */
							__( '%s (no longer an option)', 'formwerk' ),
							rule.value
					  )
					: __( 'Choose an option', 'formwerk' ),
			} );
		}
		valueControl = (
			<SelectControl
				{ ...controlProps }
				{ ...invalid( 'value' ) }
				label={ __( 'Value', 'formwerk' ) }
				value={ rule.value }
				options={ choices }
				onChange={ ( value ) => onChange( { ...rule, value } ) }
			/>
		);
	} else if ( needsValue ) {
		valueControl = (
			<TextControl
				{ ...controlProps }
				{ ...invalid( 'value' ) }
				label={ __( 'Value', 'formwerk' ) }
				type={ [ 'date', 'time' ].includes( type ) ? type : 'text' }
				inputMode={ type === 'number' ? 'decimal' : undefined }
				value={ rule.value }
				onChange={ ( value ) => onChange( { ...rule, value } ) }
			/>
		);
	}

	return (
		<fieldset
			className={ `formwerk-rule${ problem ? ' has-error' : '' }` }
			aria-describedby={ problem ? problemId : undefined }
		>
			<legend className="formwerk-rule__legend">
				{ sprintf(
					/* translators: %d: number of the rule. */
					__( 'Rule %d', 'formwerk' ),
					number
				) }
			</legend>
			<div className="formwerk-rule__controls">
				<SelectControl
					{ ...controlProps }
					{ ...invalid( 'field' ) }
					id={ `${ id }-field` }
					label={ __( 'Field', 'formwerk' ) }
					value={ rule.field }
					options={ fieldOptions }
					onChange={ ( value ) =>
						onChange(
							fitRule(
								{ ...rule, field: value },
								sources.find( ( field ) => field.id === value ),
								type
							)
						)
					}
				/>
				<SelectControl
					{ ...controlProps }
					label={ __( 'Comparison', 'formwerk' ) }
					value={ rule.op }
					options={ opsFor( type ).map( ( op ) => ( {
						value: op,
						label: opLabel( op, type ),
					} ) ) }
					onChange={ ( op ) =>
						onChange( fitRule( { ...rule, op }, source || known ) )
					}
				/>
				{ valueControl }
			</div>
			{ problem && (
				<p className="formwerk-field-error" id={ problemId }>
					{ problem.message }
				</p>
			) }
			<Button
				className="formwerk-rule__remove"
				variant="link"
				isDestructive
				onClick={ onRemove }
			>
				{ removeLabel }
			</Button>
		</fieldset>
	);
}

/**
 * Edits the condition of a field or a step: off (always shown) or rules that must all, or
 * at least one, apply. For a routing of the notification the condition is always on.
 *
 * @param {Object}   props           Props.
 * @param {string}   props.id        ID of the wrapper; jumps to errors land in it.
 * @param {Object}   props.condition Condition: { mode, rules }.
 * @param {Object[]} props.sources   Fields the rules may look at.
 * @param {Object[]} props.fields    All fields, to name rules that point elsewhere.
 * @param {boolean}  props.forStep   Whether the condition belongs to a step.
 * @param {boolean}  props.forRoute  Whether the condition decides who receives the notification.
 * @param {string}   props.error     Message from saving, or ''.
 * @param {Function} props.onChange  Receives the new condition.
 */
export default function ConditionsEditor( {
	id,
	condition,
	sources,
	fields,
	forStep = false,
	forRoute = false,
	error = '',
	onChange,
} ) {
	// Rules of a switched-off condition, so switching it on again brings them back.
	const stash = useRef( {} );
	const rules = condition?.rules || [];
	const mode = condition?.mode === 'any' ? 'any' : 'all';
	const isOn = forRoute || rules.length > 0;
	const set = ( next ) => onChange( { mode, rules, ...next } );
	const focusIn = ( selector ) =>
		window.setTimeout(
			() =>
				document
					.getElementById( id )
					?.querySelector( selector )
					?.focus(),
			80
		);

	const newRule = () => createRule( sources );

	const toggle = ( checked ) => {
		if ( checked ) {
			const kept = stash.current[ id ];
			set( kept?.rules?.length ? kept : { rules: [ newRule() ] } );
			return;
		}
		stash.current[ id ] = { mode, rules };
		set( { rules: [] } );
		speak(
			__(
				'Condition switched off. Always shown now. Switch it on again to get the rules back.',
				'formwerk'
			)
		);
	};

	const addRule = () => {
		set( { rules: [ ...rules, newRule() ] } );
		window.setTimeout(
			() =>
				document
					.getElementById( `${ id }-rule-${ rules.length }-field` )
					?.focus(),
			80
		);
	};

	const removeRule = ( index ) => {
		const next = rules.filter( ( _, position ) => position !== index );
		set( { rules: next } );
		let spoken = __( 'Rule removed. Always shown now.', 'formwerk' );
		if ( next.length ) {
			spoken = __( 'Rule removed.', 'formwerk' );
		} else if ( forRoute ) {
			spoken = __(
				'Rule removed. Add a rule, otherwise this routing cannot be saved.',
				'formwerk'
			);
		}
		speak( spoken );
		if ( next.length ) {
			window.setTimeout(
				() =>
					document
						.getElementById(
							`${ id }-rule-${ Math.min(
								index,
								next.length - 1
							) }-field`
						)
						?.focus(),
				80
			);
		} else {
			focusIn(
				forRoute
					? '.formwerk-conditions__add'
					: 'input[type="checkbox"]'
			);
		}
	};

	const toggleLabel = forStep
		? __( 'Show this step only under a condition', 'formwerk' )
		: __( 'Show this field only under a condition', 'formwerk' );

	if ( ! sources.length && ! isOn && ! forRoute ) {
		return (
			<div className="formwerk-conditions" id={ id }>
				<ToggleControl
					__nextHasNoMarginBottom
					label={ toggleLabel }
					checked={ false }
					disabled
					onChange={ () => {} }
					help={
						forStep
							? __(
									'A step can only depend on answers from earlier steps. Move a field into an earlier step first.',
									'formwerk'
							  )
							: __(
									'A field can only depend on answers that come before it. Add a field above this one first.',
									'formwerk'
							  )
					}
				/>
			</div>
		);
	}

	return (
		<div className="formwerk-conditions" id={ id }>
			{ ! forRoute && (
				<ToggleControl
					__nextHasNoMarginBottom
					label={ toggleLabel }
					checked={ isOn }
					onChange={ toggle }
					help={
						isOn
							? undefined
							: __(
									'For example: show “Billing address” only when “Different billing address” is checked. Hidden fields are never required and are not sent.',
									'formwerk'
							  )
					}
				/>
			) }
			{ error && (
				<p className="formwerk-field-error" id={ `${ id }-error` }>
					<span>
						{ __( 'Error:', 'formwerk' ) } { error }
					</span>
				</p>
			) }
			{ isOn && (
				<>
					{ rules.length > 1 && (
						<SelectControl
							{ ...controlProps }
							label={
								forRoute
									? __( 'Send when', 'formwerk' )
									: __( 'Show when', 'formwerk' )
							}
							value={ mode }
							options={ [
								{
									value: 'all',
									label: __( 'all rules apply', 'formwerk' ),
								},
								{
									value: 'any',
									label: __(
										'at least one rule applies',
										'formwerk'
									),
								},
							] }
							onChange={ ( value ) => set( { mode: value } ) }
						/>
					) }
					{ rules.map( ( rule, index ) => (
						<Rule
							key={ index }
							id={ `${ id }-rule-${ index }` }
							rule={ rule }
							number={ index + 1 }
							sources={ sources }
							fields={ fields }
							forRoute={ forRoute }
							onChange={ ( next ) =>
								set( {
									rules: rules.map( ( item, position ) =>
										position === index ? next : item
									),
								} )
							}
							onRemove={ () => removeRule( index ) }
							removeLabel={ sprintf(
								/* translators: %d: number of the rule. */
								__( 'Remove rule %d', 'formwerk' ),
								index + 1
							) }
						/>
					) ) }
					{ forRoute && ! rules.length && (
						<p className="formwerk-hint">
							{ __(
								'Add at least one rule that says when this routing applies.',
								'formwerk'
							) }
						</p>
					) }
					<Button
						className="formwerk-conditions__add"
						variant="secondary"
						icon="plus"
						onClick={ addRule }
						disabled={
							rules.length >= MAX_RULES || ! sources.length
						}
						accessibleWhenDisabled
						__next40pxDefaultSize
					>
						{ __( 'Add rule', 'formwerk' ) }
					</Button>
				</>
			) }
		</div>
	);
}
