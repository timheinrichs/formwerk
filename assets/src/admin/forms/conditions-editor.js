import { speak } from '@wordpress/a11y';
import {
	Button,
	SelectControl,
	TextControl,
	ToggleControl,
} from '@wordpress/components';
import { __, sprintf } from '@wordpress/i18n';

import { OPS_WITH_VALUE, opsFor } from '../../shared/conditions';
import { hasOptions, hasValue } from './types';

const controlProps = {
	__nextHasNoMarginBottom: true,
	__next40pxDefaultSize: true,
};

export const MAX_RULES = 20;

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
				? __( 'has chosen', 'formwerk' )
				: __( 'contains', 'formwerk' );
		case 'filled':
			return type === 'consent'
				? __( 'is checked', 'formwerk' )
				: __( 'is filled in', 'formwerk' );
		case 'empty':
			return type === 'consent'
				? __( 'is not checked', 'formwerk' )
				: __( 'is empty', 'formwerk' );
		case 'greater':
			return type === 'date'
				? __( 'is after', 'formwerk' )
				: __( 'is greater than', 'formwerk' );
		case 'less':
			return type === 'date'
				? __( 'is before', 'formwerk' )
				: __( 'is less than', 'formwerk' );
	}
	return op;
}

// A rule that fits its source: same comparison if allowed, else the first one; an option
// as value when the field offers options.
function fitRule( rule, source ) {
	const ops = opsFor( source?.type );
	const op = ops.includes( rule.op ) ? rule.op : ops[ 0 ] || 'filled';
	let value = OPS_WITH_VALUE.includes( op ) ? rule.value || '' : '';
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
				hasValue( field.type ) && order[ field.step ] < step.index
		);
	}
	const index = fields.findIndex( ( field ) => field.id === target.id );
	return fields
		.slice( 0, Math.max( 0, index ) )
		.filter( ( field ) => hasValue( field.type ) );
}

/**
 * Says whether a rule can be used, and why not.
 *
 * @param {Object}   rule    Rule.
 * @param {Object[]} sources Fields the rule may look at.
 * @param {Object[]} fields  All fields.
 * @return {string} Problem, or ''.
 */
function ruleProblem( rule, sources, fields ) {
	const source = sources.find( ( field ) => field.id === rule.field );
	if ( ! source ) {
		return fields.some( ( field ) => field.id === rule.field )
			? __(
					'This field now comes later. Choose a field that comes before.',
					'formwerk'
			  )
			: __( 'This field was removed. Choose another field.', 'formwerk' );
	}
	if ( OPS_WITH_VALUE.includes( rule.op ) ) {
		if ( rule.value.trim() === '' ) {
			return __( 'Enter the value to compare with.', 'formwerk' );
		}
		if (
			hasOptions( source.type ) &&
			! optionsOf( source ).includes( rule.value )
		) {
			return __(
				'This option no longer exists. Choose one of the current options.',
				'formwerk'
			);
		}
	}
	return '';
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
} ) {
	const source = sources.find( ( field ) => field.id === rule.field );
	const known = fields.find( ( field ) => field.id === rule.field );
	const problem = ruleProblem( rule, sources, fields );
	const type = source?.type || known?.type || 'text';
	const needsValue = OPS_WITH_VALUE.includes( rule.op );

	const fieldOptions = sources.map( ( field ) => ( {
		value: field.id,
		label: fieldName( field ),
	} ) );
	if ( ! source ) {
		fieldOptions.unshift( {
			value: rule.field,
			label: known
				? sprintf(
						/* translators: %s: field label. */
						__( '%s (comes later)', 'formwerk' ),
						fieldName( known )
				  )
				: __( '(removed field)', 'formwerk' ),
		} );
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
				label={ __( 'Value', 'formwerk' ) }
				type={ type === 'date' ? 'date' : 'text' }
				inputMode={ type === 'number' ? 'decimal' : undefined }
				value={ rule.value }
				onChange={ ( value ) => onChange( { ...rule, value } ) }
			/>
		);
	}

	return (
		<fieldset
			className={ `formwerk-rule${ problem ? ' has-error' : '' }` }
			aria-describedby={ problem ? `${ id }-problem` : undefined }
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
					id={ `${ id }-field` }
					label={ __( 'Field', 'formwerk' ) }
					value={ rule.field }
					options={ fieldOptions }
					onChange={ ( value ) =>
						onChange(
							fitRule(
								{ ...rule, field: value },
								sources.find( ( field ) => field.id === value )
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
				<p className="formwerk-field-error" id={ `${ id }-problem` }>
					{ problem }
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
 * at least one, apply.
 *
 * @param {Object}   props           Props.
 * @param {string}   props.id        Base for element IDs; `${ id }` is the toggle.
 * @param {Object}   props.condition Condition: { mode, rules }.
 * @param {Object[]} props.sources   Fields the rules may look at.
 * @param {Object[]} props.fields    All fields, to name rules that point elsewhere.
 * @param {boolean}  props.forStep   Whether the condition belongs to a step.
 * @param {string}   props.error     Message from saving, or ''.
 * @param {Function} props.onChange  Receives the new condition.
 */
export default function ConditionsEditor( {
	id,
	condition,
	sources,
	fields,
	forStep = false,
	error = '',
	onChange,
} ) {
	const rules = condition?.rules || [];
	const mode = condition?.mode === 'any' ? 'any' : 'all';
	const isOn = rules.length > 0;
	const set = ( next ) => onChange( { mode, rules, ...next } );

	const newRule = () => {
		const source = sources[ sources.length - 1 ];
		return fitRule(
			{ field: source?.id || '', op: '', value: '' },
			source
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
		speak(
			next.length
				? __( 'Rule removed.', 'formwerk' )
				: __( 'Rule removed. Always shown now.', 'formwerk' )
		);
		window.setTimeout(
			() =>
				document
					.getElementById(
						next.length
							? `${ id }-rule-${ Math.min(
									index,
									next.length - 1
							  ) }-field`
							: id
					)
					?.focus(),
			80
		);
	};

	const toggleLabel = forStep
		? __( 'Show this step only under a condition', 'formwerk' )
		: __( 'Show this field only under a condition', 'formwerk' );

	if ( ! sources.length && ! isOn ) {
		return (
			<div className="formwerk-conditions">
				<ToggleControl
					__nextHasNoMarginBottom
					id={ id }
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
		<div className="formwerk-conditions">
			<ToggleControl
				__nextHasNoMarginBottom
				id={ id }
				label={ toggleLabel }
				checked={ isOn }
				onChange={ ( checked ) =>
					set( { rules: checked ? [ newRule() ] : [] } )
				}
				help={
					isOn
						? undefined
						: __(
								'For example: show “Billing address” only when “Different billing address” is checked. Hidden fields are never required and are not sent.',
								'formwerk'
						  )
				}
			/>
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
							label={ __( 'Show when', 'formwerk' ) }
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
					<Button
						variant="secondary"
						icon="plus"
						onClick={ addRule }
						disabled={ rules.length >= MAX_RULES }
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
