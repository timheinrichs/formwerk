/**
 * Block "Formwerk form": choose a form, see it in the editor, render it on the server.
 * Fields can start with values given here, like the shortcode's [formwerk id="12" course="Basics"].
 */
import apiFetch from '@wordpress/api-fetch';
import { InspectorControls, useBlockProps } from '@wordpress/block-editor';
import { registerBlockType } from '@wordpress/blocks';
import {
	Disabled,
	PanelBody,
	Placeholder,
	SelectControl,
	Spinner,
	TextControl,
} from '@wordpress/components';
import { useEffect, useState } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import ServerSideRender from '@wordpress/server-side-render';

import { prefillValue } from '../shared/values';

// Same list as Schema::PREFILL_TYPES.
const PREFILL_TYPES = [
	'text',
	'email',
	'tel',
	'url',
	'number',
	'date',
	'time',
	'textarea',
	'select',
	'radio',
	'hidden',
];

// One control per field that can start with a value on this page.
function PrefillPanel( { formId, values, onChange } ) {
	const [ fields, setFields ] = useState( null );

	useEffect( () => {
		setFields( null );
		if ( ! formId ) {
			return;
		}
		let current = true;
		apiFetch( { path: `/formwerk/v1/forms/${ formId }` } )
			.then( ( form ) => {
				if ( current ) {
					setFields(
						( form.fields || [] ).filter(
							( field ) =>
								field.name &&
								PREFILL_TYPES.includes( field.type )
						)
					);
				}
			} )
			.catch( () => current && setFields( [] ) );
		return () => {
			current = false;
		};
	}, [ formId ] );

	if ( ! fields || ! fields.length ) {
		return null;
	}
	const set = ( name ) => ( value ) => {
		const next = { ...values, [ name ]: value };
		if ( value === '' ) {
			delete next[ name ];
		}
		onChange( next );
	};

	return (
		<PanelBody title={ __( 'Fill in advance', 'formwerk' ) }>
			<p>
				{ __(
					'Fields start with these values on this page. Leave a field empty to use its default value.',
					'formwerk'
				) }
			</p>
			{ fields.map( ( field ) => {
				const value = values?.[ field.name ] || '';
				const unfit =
					value !== '' &&
					prefillValue( field.type, value, field.options ) === null;
				const notes = [];
				if ( field.type === 'hidden' ) {
					notes.push( __( 'Hidden field.', 'formwerk' ) );
				}
				if ( unfit ) {
					notes.push(
						__(
							'This value does not fit the field and is not used.',
							'formwerk'
						)
					);
				} else if (
					field.default &&
					! [ 'select', 'radio' ].includes( field.type )
				) {
					notes.push(
						sprintf(
							/* translators: %s: default value of a field. */
							__( 'Default value: %s', 'formwerk' ),
							field.default
						)
					);
				}
				const common = {
					label: field.label || field.name,
					value,
					onChange: set( field.name ),
					help: notes.join( ' ' ) || undefined,
					className: unfit ? 'formwerk-has-error' : undefined,
					__nextHasNoMarginBottom: true,
					__next40pxDefaultSize: true,
				};
				if ( [ 'select', 'radio' ].includes( field.type ) ) {
					return (
						<SelectControl
							key={ field.id }
							{ ...common }
							options={ [
								{
									value: '',
									label: field.default
										? sprintf(
												/* translators: %s: default value of a field. */
												__(
													'Default value: %s',
													'formwerk'
												),
												field.default
										  )
										: __( 'None', 'formwerk' ),
								},
								...field.options.map( ( option ) => ( {
									value: option,
									label: option,
								} ) ),
							] }
						/>
					);
				}
				return (
					<TextControl
						key={ field.id }
						{ ...common }
						type={
							[ 'date', 'time', 'email', 'url' ].includes(
								field.type
							)
								? field.type
								: 'text'
						}
					/>
				);
			} ) }
		</PanelBody>
	);
}

function Edit( { attributes, setAttributes } ) {
	const [ forms, setForms ] = useState( null );
	const [ error, setError ] = useState( '' );
	const blockProps = useBlockProps();

	useEffect( () => {
		apiFetch( { path: '/formwerk/v1/forms' } )
			.then( ( response ) => setForms( response.forms ) )
			.catch( ( failure ) =>
				setError(
					failure?.code === 'rest_forbidden'
						? __(
								'You are not allowed to choose a form. Ask an administrator to choose it for you.',
								'formwerk'
						  )
						: __(
								'The forms could not be loaded. Reload the page to try again.',
								'formwerk'
						  )
				)
			);
	}, [] );

	const select = (
		<SelectControl
			label={ __( 'Form', 'formwerk' ) }
			value={ String( attributes.formId ) }
			onChange={ ( value ) =>
				// Values belong to the fields of one form; another form starts without them.
				setAttributes( { formId: Number( value ), values: {} } )
			}
			options={ [
				{ value: '0', label: __( 'Choose a form', 'formwerk' ) },
				...( forms || [] ).map( ( form ) => ( {
					value: String( form.id ),
					label: form.title,
				} ) ),
			] }
			__nextHasNoMarginBottom
			__next40pxDefaultSize
		/>
	);

	const preview = (
		<Disabled>
			<ServerSideRender block="formwerk/form" attributes={ attributes } />
		</Disabled>
	);
	const isDeleted =
		forms !== null &&
		attributes.formId > 0 &&
		! forms.some( ( form ) => form.id === attributes.formId );

	let content;
	if ( error ) {
		// Without the right to list forms, a chosen form is still shown; only choosing is not possible.
		content = attributes.formId ? (
			preview
		) : (
			<Placeholder
				icon="feedback"
				label={ __( 'Formwerk form', 'formwerk' ) }
			>
				<p>{ error }</p>
			</Placeholder>
		);
	} else if ( ! forms ) {
		content = (
			<Placeholder
				icon="feedback"
				label={ __( 'Formwerk form', 'formwerk' ) }
			>
				<Spinner />
			</Placeholder>
		);
	} else if ( ! attributes.formId || isDeleted ) {
		let instructions = __( 'Choose the form to show here.', 'formwerk' );
		if ( isDeleted ) {
			instructions = __(
				'The form chosen here was deleted. Choose another form, or remove this block.',
				'formwerk'
			);
		} else if ( ! forms.length ) {
			instructions = __(
				'There are no forms yet. Create one under Formwerk → Forms, then come back.',
				'formwerk'
			);
		}
		content = (
			<Placeholder
				icon="feedback"
				label={ __( 'Formwerk form', 'formwerk' ) }
				instructions={ instructions }
			>
				{ forms.length > 0 && select }
			</Placeholder>
		);
	} else {
		content = preview;
	}

	return (
		<div { ...blockProps }>
			{ forms && forms.length > 0 && (
				<InspectorControls>
					<PanelBody title={ __( 'Form', 'formwerk' ) }>
						{ select }
					</PanelBody>
					<PrefillPanel
						formId={ isDeleted ? 0 : attributes.formId }
						values={ attributes.values || {} }
						onChange={ ( values ) => setAttributes( { values } ) }
					/>
				</InspectorControls>
			) }
			{ content }
		</div>
	);
}

registerBlockType( 'formwerk/form', {
	apiVersion: 3,
	title: __( 'Formwerk form', 'formwerk' ),
	description: __( 'Shows a form you built with Formwerk.', 'formwerk' ),
	icon: 'feedback',
	category: 'widgets',
	keywords: [ __( 'contact', 'formwerk' ), __( 'registration', 'formwerk' ) ],
	attributes: {
		formId: { type: 'number', default: 0 },
		values: { type: 'object', default: {} },
	},
	supports: { html: false, align: [ 'wide', 'full' ] },
	edit: Edit,
	save: () => null,
} );
