import apiFetch from '@wordpress/api-fetch';
import { speak } from '@wordpress/a11y';
import {
	Button,
	Card,
	CardBody,
	Notice,
	RadioControl,
	Snackbar,
	Spinner,
	TabPanel,
	TextControl,
	TextareaControl,
} from '@wordpress/components';
import { useEffect, useRef, useState } from '@wordpress/element';
import { __, _n, sprintf } from '@wordpress/i18n';

import { describeError } from '../smtp/errors';
import FieldList from './field-list';
import FieldSettings from './field-settings';
import { Shortcode } from './form-list';
import ConfirmationTab from './confirmation-tab';
import MailTab from './mail-tab';
import Preview from './preview';
import { moveToStep, orderBySteps } from './layout';
import { createField, typeLabel } from './types';

const controlProps = {
	__nextHasNoMarginBottom: true,
	__next40pxDefaultSize: true,
};

const NARROW = '(max-width: 782px)';

// Which tab an error belongs to, by the start of its path.
const tabOf = ( path ) => {
	if ( path.startsWith( 'mail' ) ) {
		return 'mail';
	}
	if ( path.startsWith( 'confirm' ) ) {
		return 'confirm';
	}
	return path.startsWith( 'fields' ) || path === 'steps' ? 'fields' : null;
};

// As on the server (Schema::MAX_STEPS).
const MAX_STEPS = 20;

// IDs for new steps, in the form the server keeps.
const newStepId = () => `s${ Math.random().toString( 36 ).slice( 2, 10 ) }`;

// Errors in the order of the page: name, fields from top to bottom, then the email.
const PATH_ORDER = [
	'title',
	'steps',
	'fields',
	'mail.to',
	'mail.routes',
	'mail.subject',
	'mail.body',
	'confirm.to_field',
	'confirm.subject',
	'confirm.body',
	'form',
];
const sortErrors = ( list, fields ) =>
	[ ...list ].sort( ( a, b ) => {
		const byPath =
			PATH_ORDER.indexOf( a.path ) - PATH_ORDER.indexOf( b.path );
		if ( byPath !== 0 ) {
			return byPath;
		}
		if ( a.path === 'mail.routes' ) {
			return ( a.route ?? 0 ) - ( b.route ?? 0 );
		}
		const index = ( error ) =>
			fields.findIndex( ( field ) => field.id === error.field );
		return index( a ) - index( b );
	} );

// Focuses an element; for a group (like a condition), its first invalid or first control.
const focusById = ( id, delay = 60 ) =>
	window.setTimeout( () => {
		const element = document.getElementById( id );
		const controls = 'input, select, textarea, button';
		const target =
			! element || element.matches( `${ controls }, [tabindex]` )
				? element
				: element.querySelector( '[aria-invalid="true"]' ) ||
				  element.querySelector( controls );
		target?.focus();
	}, delay );

export default function Builder( {
	formId,
	focusTitle,
	onDirtyChange,
	onBack,
	onCreated,
} ) {
	const [ form, setForm ] = useState( null );
	const [ saved, setSaved ] = useState( null );
	const [ loadError, setLoadError ] = useState( '' );
	const [ attempt, setAttempt ] = useState( 0 );
	const [ errors, setErrors ] = useState( [] );
	const [ notice, setNotice ] = useState( null );
	const [ isSaving, setIsSaving ] = useState( false );
	const [ selectedId, setSelectedId ] = useState( null );
	// The step whose condition is unfolded in the field list.
	const [ openStepCondition, setOpenStepCondition ] = useState( null );
	const [ tab, setTab ] = useState( { name: 'fields', key: 0 } );
	const [ panel, setPanel ] = useState( 'settings' );
	const [ removed, setRemoved ] = useState( null );
	const loaded = useRef( null );
	const sent = useRef( null );
	const noticeRef = useRef();

	const isDirty =
		form !== null && JSON.stringify( form ) !== JSON.stringify( saved );

	useEffect( () => {
		// Load once per attempt. When a new form gets its ID after saving, nothing is reloaded.
		if ( loaded.current === attempt ) {
			return;
		}
		loaded.current = attempt;
		setLoadError( '' );
		apiFetch( { path: `/formwerk/v1/forms/${ formId }` } )
			.then( ( response ) => {
				setForm( response );
				setSaved( response );
				setSelectedId( response.fields[ 0 ]?.id || null );
				if ( focusTitle ) {
					focusById( 'formwerk-form-title' );
				}
			} )
			.catch( ( error ) =>
				setLoadError(
					error?.code === 'formwerk_form_missing'
						? error.message
						: describeError(
								error,
								__(
									'The form could not be loaded.',
									'formwerk'
								)
						  )
				)
			);
	}, [ formId, attempt, focusTitle ] );

	useEffect( () => onDirtyChange( isDirty ), [ isDirty, onDirtyChange ] );

	useEffect( () => {
		if ( ! isDirty ) {
			return undefined;
		}
		const warn = ( event ) => {
			event.preventDefault();
			event.returnValue = '';
		};
		window.addEventListener( 'beforeunload', warn );
		return () => window.removeEventListener( 'beforeunload', warn );
	}, [ isDirty ] );

	// The page heading says what is being done. While an existing form is still
	// loading, its ID from the address already tells.
	const isEditing = Boolean( form?.id || formId > 0 );
	useEffect( () => {
		const heading = document.querySelector( '.wrap > h1' );
		if ( ! heading ) {
			return undefined;
		}
		const original = heading.textContent;
		heading.textContent = isEditing
			? __( 'Edit form', 'formwerk' )
			: __( 'Add form', 'formwerk' );
		return () => {
			heading.textContent = original;
		};
	}, [ isEditing ] );

	if ( loadError ) {
		return (
			<Notice
				status="error"
				isDismissible={ false }
				className="formwerk-load-error"
			>
				<p>{ loadError }</p>
				<div className="formwerk-modal-actions formwerk-modal-actions--start">
					<Button
						variant="secondary"
						onClick={ () => setAttempt( ( value ) => value + 1 ) }
						__next40pxDefaultSize
					>
						{ __( 'Try again', 'formwerk' ) }
					</Button>
					<Button
						variant="tertiary"
						onClick={ onBack }
						__next40pxDefaultSize
					>
						{ __( 'Back to all forms', 'formwerk' ) }
					</Button>
				</div>
			</Notice>
		);
	}
	if ( ! form ) {
		return (
			<p className="formwerk-loading" role="status">
				<Spinner />
				{ __( 'Loading form…', 'formwerk' ) }
			</p>
		);
	}

	const errorAt = ( path ) =>
		errors.find( ( error ) => error.path === path && ! error.field )
			?.message;
	const fieldError = ( id ) => errors.find( ( error ) => error.field === id );
	const typeError = errors.find(
		( error ) => error.code === 'steps_required'
	)?.message;
	const errorIds = errors.map( ( error ) => error.field ).filter( Boolean );
	const mailErrors = {
		'mail.to': errorAt( 'mail.to' ),
		'mail.subject': errorAt( 'mail.subject' ),
		'mail.body': errorAt( 'mail.body' ),
		'confirm.to_field': errorAt( 'confirm.to_field' ),
		'confirm.subject': errorAt( 'confirm.subject' ),
		'confirm.body': errorAt( 'confirm.body' ),
	};
	const routeErrors = errors.filter(
		( error ) => error.path === 'mail.routes'
	);
	const tabHasError = ( name ) =>
		errors.some( ( error ) => tabOf( error.path ) === name );

	const dropErrors = ( predicate ) =>
		setErrors( ( current ) =>
			current.filter( ( error ) => ! predicate( error ) )
		);

	const updateForm = ( next ) => {
		// A changed part is assumed corrected; saving checks it again.
		if ( next.title !== form.title ) {
			dropErrors( ( error ) => error.path === 'title' );
		}
		[ 'to', 'subject', 'body' ].forEach( ( key ) => {
			if ( next.mail[ key ] !== form.mail[ key ] ) {
				dropErrors( ( error ) => error.path === `mail.${ key }` );
			}
		} );
		// A changed routing is assumed corrected. Removing one keeps the errors of the others and
		// moves them along, so nothing looks fixed that is not.
		const before = form.mail.routes || [];
		const after = next.mail.routes || [];
		if ( before !== after ) {
			const removedAt =
				after.length === before.length - 1
					? before.findIndex(
							( route, index ) => route !== after[ index ]
					  )
					: -1;
			setErrors( ( current ) =>
				current
					.filter(
						( error ) =>
							error.path !== 'mail.routes' ||
							( removedAt >= 0
								? error.route !== removedAt
								: before[ error.route ] ===
								  after[ error.route ] ) ||
							error.route === undefined
					)
					.map( ( error ) =>
						error.path === 'mail.routes' &&
						removedAt >= 0 &&
						error.route > removedAt
							? { ...error, route: error.route - 1 }
							: error
					)
			);
		}
		[ 'enabled', 'to_field', 'subject', 'body' ].forEach( ( key ) => {
			if ( next.confirm[ key ] !== form.confirm[ key ] ) {
				dropErrors( ( error ) =>
					key === 'enabled'
						? error.path.startsWith( 'confirm.' )
						: error.path === `confirm.${ key }`
				);
			}
		} );
		setForm( next );
	};

	// Steps only order the fields of a form shown in steps; a simple form just remembers them.
	const arrange = ( fields, current, steps = current.steps ) =>
		current.settings?.type === 'steps'
			? orderBySteps( fields, steps )
			: fields;

	const setFields = ( fields ) =>
		setForm( ( current ) => ( {
			...current,
			fields: arrange( fields, current ),
		} ) );

	const inSteps = form?.settings?.type === 'steps';

	// Switching to steps the first time puts all fields into one step; switching back keeps
	// the steps, so nothing is lost when trying both.
	const setType = ( type ) => {
		setForm( ( current ) => {
			const steps =
				type === 'steps' && ! current.steps?.length
					? [ { id: newStepId(), title: '' } ]
					: current.steps || [];
			return {
				...current,
				settings: { ...current.settings, type },
				steps,
				fields: arrange(
					current.fields.map( ( field ) =>
						steps.some( ( step ) => step.id === field.step )
							? field
							: { ...field, step: steps[ 0 ]?.id || '' }
					),
					{ ...current, settings: { ...current.settings, type } },
					steps
				),
			};
		} );
		dropErrors( ( error ) => error.path === 'steps' );
	};

	const setSteps = ( steps ) =>
		setForm( ( current ) => ( {
			...current,
			steps,
			fields: arrange( current.fields, current, steps ),
		} ) );

	const stepName = ( step, index ) =>
		step?.title ||
		sprintf(
			/* translators: %d: number of the step. */
			__( 'Step %d', 'formwerk' ),
			index + 1
		);

	const addStep = () => {
		if ( form.steps.length >= MAX_STEPS ) {
			return;
		}
		const step = { id: newStepId(), title: '' };
		setSteps( [ ...form.steps, step ] );
		dropErrors( ( error ) => error.code === 'steps_required' );
		focusById( `formwerk-step-${ step.id }-title`, 80 );
		speak(
			sprintf(
				/* translators: %d: number of the step. */
				__( 'Step %d added.', 'formwerk' ),
				form.steps.length + 1
			)
		);
	};

	const renameStep = ( id, title ) => {
		setSteps(
			form.steps.map( ( step ) =>
				step.id === id ? { ...step, title } : step
			)
		);
	};

	const setStepCondition = ( id, conditions ) => {
		setSteps(
			form.steps.map( ( step ) =>
				step.id === id ? { ...step, conditions } : step
			)
		);
		dropErrors(
			( error ) =>
				error.step === id && error.code.startsWith( 'condition_' )
		);
	};

	const moveStep = ( id, direction ) => {
		const from = form.steps.findIndex( ( step ) => step.id === id );
		const to = from + direction;
		if ( to < 0 || to >= form.steps.length ) {
			return;
		}
		const steps = [ ...form.steps ];
		steps.splice( to, 0, ...steps.splice( from, 1 ) );
		setSteps( steps );
		// Stays on the arrow, so a step can be moved several places in a row.
		const edge = direction < 0 ? to === 0 : to === steps.length - 1;
		focusById(
			`formwerk-step-${ id }-${ direction < 0 !== edge ? 'up' : 'down' }`,
			80
		);
		speak(
			sprintf(
				/* translators: 1: step title, 2: new position, 3: number of steps. */
				__( 'Step “%1$s” is now step %2$d of %3$d.', 'formwerk' ),
				stepName( form.steps[ from ], from ),
				to + 1,
				steps.length
			)
		);
	};

	// Its fields go to the step before (or after, for the first one); undo brings everything back.
	const removeStep = ( id ) => {
		const index = form.steps.findIndex( ( step ) => step.id === id );
		const target = form.steps[ index - 1 ] || form.steps[ index + 1 ];
		if ( ! target ) {
			return;
		}
		setRemoved( {
			step: form.steps[ index ],
			index,
			before: { steps: form.steps, fields: form.fields },
		} );
		const steps = form.steps.filter( ( step ) => step.id !== id );
		setForm( ( current ) => ( {
			...current,
			steps,
			fields: arrange(
				current.fields.map( ( field ) =>
					field.step === id ? { ...field, step: target.id } : field
				),
				current,
				steps
			),
		} ) );
		dropErrors( ( error ) => error.step === id );
		focusById( `formwerk-step-${ target.id }-title`, 80 );
	};

	const showTab = ( name ) =>
		setTab( ( current ) => ( { name, key: current.key + 1 } ) );

	const selectField = ( id, { reveal = false } = {} ) => {
		setSelectedId( id );
		setPanel( 'settings' );
		// On narrow screens the settings are below the whole list: take the person there.
		if ( reveal && window.matchMedia( NARROW ).matches ) {
			window.setTimeout( () => {
				const heading = document.getElementById(
					'formwerk-settings-heading'
				);
				heading?.scrollIntoView( {
					block: 'start',
					behavior: 'smooth',
				} );
				heading?.focus( { preventScroll: true } );
			}, 50 );
		}
	};

	const addField = ( type, stepId = null ) => {
		const created = createField( type );
		// Hidden fields are never seen, so two of them must not share a label in the list.
		if ( type === 'hidden' ) {
			const labels = form.fields.map( ( item ) => item.label );
			for ( let number = 2; labels.includes( created.label ); number++ ) {
				created.label = `${ createField( type ).label } ${ number }`;
			}
		}
		const field = {
			...created,
			// A hidden field always belongs to the first step, so its value is always sent.
			step:
				( type === 'hidden' ? form.steps?.[ 0 ]?.id : stepId ) ||
				form.steps?.[ form.steps.length - 1 ]?.id ||
				'',
		};
		setFields( [ ...form.fields, field ] );
		// The confirmation is on but has no email field to go to yet: this one is it.
		if (
			type === 'email' &&
			form.confirm?.enabled &&
			! form.fields.some(
				( item ) =>
					item.type === 'email' &&
					( item.name || item.id ) === form.confirm.to_field
			)
		) {
			setForm( ( current ) => ( {
				...current,
				confirm: { ...current.confirm, to_field: field.id },
			} ) );
		}
		selectField( field.id );
		dropErrors( ( error ) => error.code === 'fields_required' );
		if (
			type === 'hidden' &&
			inSteps &&
			stepId &&
			stepId !== form.steps[ 0 ]?.id
		) {
			speak(
				__(
					'Hidden fields always belong to step 1, so their value is always sent. The field was added there.',
					'formwerk'
				)
			);
		}
		// Put the cursor into the label, so the default can be overwritten at once.
		window.setTimeout( () => {
			const input = document.getElementById(
				`formwerk-field-${ field.id }-label`
			);
			input?.focus();
			input?.select();
		}, 80 );
	};

	const removeField = ( id ) => {
		const index = form.fields.findIndex( ( field ) => field.id === id );
		const field = form.fields[ index ];
		const fields = form.fields.filter( ( item ) => item.id !== id );
		setFields( fields );
		dropErrors( ( error ) => error.field === id );
		// Rules that look at the field stay and are marked, so nothing becomes shown or
		// required unnoticed. Undo makes them valid again. The snackbar says so and is read out.
		const uses = ( item ) =>
			( item.conditions?.rules || [] ).some(
				( rule ) => rule.field === id
			);
		const users = [ ...form.fields, ...( form.steps || [] ) ].filter(
			uses
		).length;
		const routeUsers = ( form.mail.routes || [] ).filter( uses ).length;
		setRemoved( { field, index, users, routeUsers } );
		const next = fields[ index ] || fields[ index - 1 ];
		if ( selectedId === id ) {
			setSelectedId( next?.id || null );
		}
		focusById( next ? `formwerk-row-${ next.id }` : 'formwerk-add-field' );
	};

	const undoRemove = () => {
		if ( ! removed ) {
			return;
		}
		if ( removed.step ) {
			// The step comes back with its fields. Changes made since stay: other steps' titles
			// and conditions, field contents, and fields added in the meantime (removed ones
			// stay removed).
			const current = new Map(
				form.steps.map( ( step ) => [ step.id, step ] )
			);
			const steps = removed.before.steps.map( ( step ) =>
				current.has( step.id )
					? {
							...step,
							title: current.get( step.id ).title,
							conditions: current.get( step.id ).conditions,
					  }
					: step
			);
			const before = new Map(
				removed.before.fields.map( ( field ) => [ field.id, field ] )
			);
			setForm( ( value ) => ( {
				...value,
				steps,
				fields: arrange(
					value.fields.map( ( field ) =>
						before.has( field.id )
							? {
									...field,
									step: before.get( field.id ).step,
							  }
							: field
					),
					value,
					steps
				),
			} ) );
			focusById( `formwerk-step-${ removed.step.id }-title`, 80 );
			setRemoved( null );
			return;
		}
		const fields = [ ...form.fields ];
		fields.splice( removed.index, 0, removed.field );
		setFields( fields );
		selectField( removed.field.id );
		focusById( `formwerk-row-${ removed.field.id }` );
		setRemoved( null );
	};

	const updateField = ( field ) => {
		const index = form.fields.findIndex( ( item ) => item.id === field.id );
		if (
			index >= 0 &&
			inSteps &&
			field.step !== form.fields[ index ].step
		) {
			// Chosen in the settings: the field goes to the end of the other step.
			setFields(
				moveToStep(
					form.fields.map( ( item ) =>
						item.id === field.id
							? { ...field, step: item.step }
							: item
					),
					form.steps,
					index,
					field.step
				)
			);
			dropErrors( ( error ) => error.field === field.id );
			return;
		}
		setFields(
			form.fields.map( ( item ) =>
				item.id === field.id ? field : item
			)
		);
		dropErrors( ( error ) => error.field === field.id );
	};

	const goToError = ( error ) => ( event ) => {
		event.preventDefault();
		const name = tabOf( error.path );
		if ( name ) {
			showTab( name );
		}
		let target = 'formwerk-form-title';
		if ( error.field ) {
			selectField( error.field );
			let part = 'label';
			if ( error.code === 'options_required' ) {
				part = 'options';
			} else if ( error.code === 'default_invalid' ) {
				part = 'default';
			} else if ( error.code === 'prefill_reserved' ) {
				part = 'prefill';
			} else if ( error.code.startsWith( 'condition_' ) ) {
				part = 'condition';
			}
			target = `formwerk-field-${ error.field }-${ part }`;
		} else if ( error.path === 'steps' ) {
			if ( error.step && error.code.startsWith( 'condition_' ) ) {
				setOpenStepCondition( error.step );
			}
			target = error.step
				? `formwerk-step-${ error.step }-${
						error.code.startsWith( 'condition_' )
							? 'condition'
							: 'title'
				  }`
				: 'formwerk-type-0';
		} else if ( error.path === 'fields' ) {
			target = inSteps ? 'formwerk-add-step' : 'formwerk-add-field';
		} else if ( error.path === 'mail.routes' ) {
			const addressError =
				error.code.startsWith( 'route_to' ) ||
				error.code === 'mail_to_not_allowed';
			target =
				error.route === undefined || error.route === null
					? 'formwerk-mail-route-add'
					: `formwerk-mail-route-${ error.route }-${
							addressError ? 'to' : 'condition'
					  }`;
		} else if ( error.path.startsWith( 'mail.' ) ) {
			target = `formwerk-mail-${ error.path.slice( 5 ) }`;
		} else if ( error.path.startsWith( 'confirm.' ) ) {
			target = `formwerk-confirm-${ error.path.slice( 8 ) }`;
		}
		focusById( target, 120 );
	};

	const errorLabel = ( error ) => {
		if ( error.field ) {
			const field = form.fields.find(
				( item ) => item.id === error.field
			);
			return sprintf(
				/* translators: 1: field label, 2: field type. */
				__( 'Field “%1$s” (%2$s)', 'formwerk' ),
				field?.label || __( '(no label)', 'formwerk' ),
				typeLabel( field?.type )
			);
		}
		if ( error.path === 'mail.routes' ) {
			return error.route === undefined || error.route === null
				? __( 'Routing by answers', 'formwerk' )
				: sprintf(
						/* translators: %d: number of the routing. */
						__( 'Routing %d', 'formwerk' ),
						error.route + 1
				  );
		}
		if ( error.path === 'steps' ) {
			const index = form.steps.findIndex(
				( step ) => step.id === error.step
			);
			return index >= 0
				? stepName( form.steps[ index ], index )
				: __( 'Form type', 'formwerk' );
		}
		return (
			{
				title: __( 'Name of the form', 'formwerk' ),
				fields: __( 'Fields', 'formwerk' ),
				'mail.to': __( 'Send to', 'formwerk' ),
				'mail.subject': __( 'Subject', 'formwerk' ),
				'mail.body': __( 'Email text', 'formwerk' ),
				'confirm.to_field': __( 'Confirmation: recipient', 'formwerk' ),
				'confirm.subject': __( 'Confirmation: subject', 'formwerk' ),
				'confirm.body': __( 'Confirmation: text', 'formwerk' ),
			}[ error.path ] || __( 'Form', 'formwerk' )
		);
	};

	const save = ( event ) => {
		event?.preventDefault();
		if ( isSaving ) {
			return;
		}
		setIsSaving( true );
		setNotice( null );
		setRemoved( null );
		sent.current = JSON.stringify( form );

		apiFetch( {
			path: form.id
				? `/formwerk/v1/forms/${ form.id }`
				: '/formwerk/v1/forms',
			method: 'POST',
			data: {
				title: form.title,
				steps: form.steps || [],
				fields: form.fields.map( ( field ) => ( {
					...field,
					options: field.options
						.map( ( option ) => option.trim() )
						.filter( Boolean ),
				} ) ),
				mail: form.mail,
				confirm: form.confirm,
				messages: form.messages,
				settings: form.settings,
			},
		} )
			.then( ( response ) => {
				const isNew = ! form.id;
				setSaved( response );
				setErrors( [] );
				// Keep what was typed while saving; only take over the names and the ID from the server.
				setForm( ( current ) => {
					if ( JSON.stringify( current ) === sent.current ) {
						return response;
					}
					return {
						...current,
						id: response.id,
						imported: response.imported,
						fields: current.fields.map( ( field ) => {
							const match = response.fields.find(
								( item ) => item.id === field.id
							);
							return match && ! field.name
								? { ...field, name: match.name }
								: field;
						} ),
					};
				} );
				setNotice( {
					status: 'success',
					message: isNew
						? __(
								'Form saved. To show it on your website, add the “Formwerk form” block to a page, or paste this shortcode:',
								'formwerk'
						  )
						: __( 'Form saved.', 'formwerk' ),
					shortcode: isNew ? response.id : null,
				} );
				if ( isNew ) {
					onCreated( response.id );
				}
			} )
			.catch( ( error ) => {
				const list = sortErrors(
					error?.data?.errors || [],
					form.fields
				);
				setErrors( list );
				setNotice( {
					status: 'error',
					hadErrors: list.length > 0,
					message: list.length
						? error.message
						: describeError(
								error,
								__(
									'The form was not saved. Your changes are still here.',
									'formwerk'
								)
						  ),
				} );
				focusById( 'formwerk-builder-notice', 0 );
			} )
			.finally( () => setIsSaving( false ) );
	};

	const selectedIndex = form.fields.findIndex(
		( field ) => field.id === selectedId
	);
	const selected = form.fields[ selectedIndex ];
	const mark = ( title, name ) => {
		if ( tabHasError( name ) ) {
			return sprintf(
				/* translators: %s: tab title. */
				__( '%s (needs attention)', 'formwerk' ),
				title
			);
		}
		// An imported form keeps the notification tab marked until it is saved.
		if ( name === 'mail' && form.imported ) {
			return sprintf(
				/* translators: %s: tab title. */
				__( '%s (check recipients)', 'formwerk' ),
				title
			);
		}
		return title;
	};

	let status = '';
	if ( isDirty ) {
		status = __( 'Unsaved changes', 'formwerk' );
	} else if ( form.imported ) {
		status = __( 'Imported: check and save', 'formwerk' );
	} else if ( form.id > 0 ) {
		status = __( 'All changes saved', 'formwerk' );
	} else {
		status = __( 'Not saved yet', 'formwerk' );
	}

	const importedNote = __(
		'This form was imported. The addresses under “Send to” and “Routing by answers” come from the site it was exported from. Check them and save the form when they are right; only then does this note disappear.',
		'formwerk'
	);

	// All listed points are corrected: say so instead of keeping a red box with nothing in it.
	const allCorrected =
		notice?.status === 'error' && notice.hadErrors && errors.length === 0;

	return (
		<form className="formwerk-builder" onSubmit={ save } noValidate>
			<div className="formwerk-builder__bar">
				<Button variant="link" onClick={ onBack }>
					← { __( 'All forms', 'formwerk' ) }
				</Button>
				<div className="formwerk-builder__save">
					<span className="formwerk-status" role="status">
						{ status }
					</span>
					<Button
						variant="primary"
						type="submit"
						isBusy={ isSaving }
						disabled={
							isSaving ||
							( ! isDirty && form.id > 0 && ! form.imported )
						}
						accessibleWhenDisabled
						__next40pxDefaultSize
					>
						{ isSaving
							? __( 'Saving…', 'formwerk' )
							: __( 'Save form', 'formwerk' ) }
					</Button>
				</div>
			</div>

			<TextControl
				{ ...controlProps }
				id="formwerk-form-title"
				className={ `formwerk-builder__title${
					errorAt( 'title' ) ? ' formwerk-has-error' : ''
				}` }
				label={ __( 'Name of the form', 'formwerk' ) }
				value={ form.title }
				onChange={ ( title ) => updateForm( { ...form, title } ) }
				placeholder={ __(
					'For example “Contact” or “Course registration”',
					'formwerk'
				) }
				aria-invalid={ errorAt( 'title' ) ? 'true' : undefined }
				help={
					errorAt( 'title' ) ? (
						<span className="formwerk-field-error">
							<span>
								{ __( 'Error:', 'formwerk' ) }{ ' ' }
								{ errorAt( 'title' ) }
							</span>
						</span>
					) : (
						__(
							'Visitors do not see this name on the page. In emails it appears wherever {form} is used.',
							'formwerk'
						)
					)
				}
			/>

			<RadioControl
				id="formwerk-type"
				className={ `formwerk-type${
					typeError ? ' formwerk-has-error' : ''
				}` }
				label={ __( 'Form type', 'formwerk' ) }
				selected={ inSteps ? 'steps' : 'simple' }
				options={ [
					{
						value: 'simple',
						label: __(
							'Simple: all fields on one page',
							'formwerk'
						),
					},
					{
						value: 'steps',
						label: __(
							'In steps: one step at a time, with Next and Back',
							'formwerk'
						),
					},
				] }
				onChange={ setType }
				help={
					typeError ||
					__(
						'Steps suit long forms. Without JavaScript, visitors see all steps one below the other.',
						'formwerk'
					)
				}
			/>

			{ notice && (
				<div
					ref={ noticeRef }
					id="formwerk-builder-notice"
					tabIndex={ -1 }
					className="formwerk-notice"
				>
					<Notice
						status={ allCorrected ? 'info' : notice.status }
						onRemove={ () => setNotice( null ) }
						spokenMessage={ notice.message }
					>
						<p>
							{ allCorrected
								? __(
										'All points are corrected. Save the form now.',
										'formwerk'
								  )
								: notice.message }
						</p>
						{ notice.shortcode && (
							<p>
								<Shortcode id={ notice.shortcode } />
							</p>
						) }
						{ notice.status === 'error' && errors.length > 0 && (
							<ul>
								{ errors.map( ( error, index ) => (
									<li key={ index }>
										<a
											href="#formwerk-form-title"
											onClick={ goToError( error ) }
										>
											{ errorLabel( error ) }
										</a>
										{ ': ' }
										{ error.message }
									</li>
								) ) }
							</ul>
						) }
					</Notice>
				</div>
			) }

			{ form.imported && (
				<Notice
					status="warning"
					isDismissible={ false }
					className="formwerk-imported"
					// A plain text: rendering the button inside for the announcement would break React.
					spokenMessage={ importedNote }
				>
					<p>{ importedNote }</p>
					{ tab.name !== 'mail' && (
						<Button
							variant="secondary"
							onClick={ () => {
								showTab( 'mail' );
								focusById( 'formwerk-mail-to' );
							} }
							__next40pxDefaultSize
						>
							{ __( 'Check recipients', 'formwerk' ) }
						</Button>
					) }
				</Notice>
			) }

			<TabPanel
				key={ tab.key }
				className="formwerk-tabs"
				initialTabName={ tab.name }
				onSelect={ ( name ) =>
					setTab( ( current ) => ( { ...current, name } ) )
				}
				tabs={ [
					{
						name: 'fields',
						title: mark( __( 'Fields', 'formwerk' ), 'fields' ),
					},
					{
						name: 'mail',
						title: mark( __( 'Notification', 'formwerk' ), 'mail' ),
					},
					{
						name: 'confirm',
						title: mark(
							__( 'Confirmation', 'formwerk' ),
							'confirm'
						),
					},
					{
						name: 'messages',
						title: __( 'Messages and spam protection', 'formwerk' ),
					},
				] }
			>
				{ ( current ) => (
					<Card className="formwerk-card formwerk-tab">
						<CardBody>
							{ current.name === 'fields' && (
								<div className="formwerk-builder__columns">
									<div>
										<h2>{ __( 'Fields', 'formwerk' ) }</h2>
										<FieldList
											fields={ form.fields }
											selectedId={ selectedId }
											errorIds={ errorIds }
											steps={
												inSteps ? form.steps : null
											}
											stepErrors={ errors.filter(
												( error ) =>
													error.path === 'steps' &&
													error.step &&
													! error.code.startsWith(
														'condition_'
													)
											) }
											stepConditionErrors={ errors.filter(
												( error ) =>
													error.path === 'steps' &&
													error.step &&
													error.code.startsWith(
														'condition_'
													)
											) }
											onRenameStep={ renameStep }
											openStepCondition={
												openStepCondition
											}
											onToggleStepCondition={ ( id ) =>
												setOpenStepCondition(
													( open ) =>
														open === id ? null : id
												)
											}
											onStepCondition={ setStepCondition }
											onMoveStep={ moveStep }
											onRemoveStep={ removeStep }
											onAddStep={ addStep }
											maxSteps={ MAX_STEPS }
											onSelect={ ( id ) =>
												selectField( id, {
													reveal: true,
												} )
											}
											onChange={ setFields }
											onAdd={ addField }
											onRemove={ removeField }
										/>
									</div>
									<div className="formwerk-builder__side">
										<div
											className="formwerk-switch"
											role="group"
											aria-label={ __(
												'Show',
												'formwerk'
											) }
										>
											<Button
												variant={
													panel === 'settings'
														? 'primary'
														: 'secondary'
												}
												aria-pressed={
													panel === 'settings'
												}
												onClick={ () =>
													setPanel( 'settings' )
												}
												__next40pxDefaultSize
											>
												{ __(
													'Field settings',
													'formwerk'
												) }
											</Button>
											<Button
												variant={
													panel === 'preview'
														? 'primary'
														: 'secondary'
												}
												aria-pressed={
													panel === 'preview'
												}
												onClick={ () =>
													setPanel( 'preview' )
												}
												__next40pxDefaultSize
											>
												{ __( 'Preview', 'formwerk' ) }
											</Button>
										</div>
										{ panel === 'settings' ? (
											<>
												<h2
													id="formwerk-settings-heading"
													tabIndex={ -1 }
												>
													{ __(
														'Field settings',
														'formwerk'
													) }
												</h2>
												<FieldSettings
													field={ selected }
													error={
														selected &&
														fieldError(
															selected.id
														)
													}
													steps={
														inSteps
															? form.steps
															: null
													}
													fields={ form.fields }
													formId={ form.id }
													onChange={ updateField }
												/>
											</>
										) : (
											<Preview
												fields={ form.fields }
												steps={
													inSteps ? form.steps : null
												}
												messages={ form.messages }
												submitLabel={
													form.messages.submit
												}
											/>
										) }
									</div>
								</div>
							) }
							{ current.name === 'mail' && (
								<MailTab
									form={ form }
									errors={ mailErrors }
									routeErrors={ routeErrors }
									onChange={ updateForm }
								/>
							) }
							{ current.name === 'confirm' && (
								<ConfirmationTab
									form={ form }
									errors={ mailErrors }
									onChange={ updateForm }
								/>
							) }
							{ current.name === 'messages' && (
								<div className="formwerk-fields formwerk-messages">
									<TextControl
										{ ...controlProps }
										label={ __(
											'Text on the send button',
											'formwerk'
										) }
										value={ form.messages.submit }
										onChange={ ( submit ) =>
											setForm( {
												...form,
												messages: {
													...form.messages,
													submit,
												},
											} )
										}
									/>
									{ inSteps && (
										<>
											<TextControl
												{ ...controlProps }
												label={ __(
													'Text on the button to the next step',
													'formwerk'
												) }
												value={ form.messages.next }
												onChange={ ( next ) =>
													setForm( {
														...form,
														messages: {
															...form.messages,
															next,
														},
													} )
												}
											/>
											<TextControl
												{ ...controlProps }
												label={ __(
													'Text on the button to the previous step',
													'formwerk'
												) }
												value={ form.messages.back }
												onChange={ ( back ) =>
													setForm( {
														...form,
														messages: {
															...form.messages,
															back,
														},
													} )
												}
											/>
										</>
									) }
									<TextareaControl
										{ ...controlProps }
										label={ __(
											'Message after sending',
											'formwerk'
										) }
										value={ form.messages.success }
										onChange={ ( success ) =>
											setForm( {
												...form,
												messages: {
													...form.messages,
													success,
												},
											} )
										}
										help={ __(
											'Replaces the form once a submission was saved. Say what happens next, for example when you will reply.',
											'formwerk'
										) }
										rows={ 3 }
									/>
									<h3>
										{ __( 'Spam protection', 'formwerk' ) }
									</h3>
									<TextControl
										{ ...controlProps }
										label={ __(
											'Links allowed per submission',
											'formwerk'
										) }
										type="number"
										min={ 0 }
										max={ 50 }
										value={ String(
											form.settings.max_links
										) }
										onChange={ ( value ) =>
											setForm( {
												...form,
												settings: {
													...form.settings,
													max_links: Math.max(
														0,
														Math.trunc(
															Number( value )
														) || 0
													),
												},
											} )
										}
										help={ __(
											'Spam often contains many links. Submissions with more links than this are rejected with a note to the sender. 0 means no limit.',
											'formwerk'
										) }
									/>
								</div>
							) }
						</CardBody>
					</Card>
				) }
			</TabPanel>

			{ removed && (
				<div className="formwerk-snackbar">
					<Snackbar
						onRemove={ () => setRemoved( null ) }
						actions={ [
							{
								label: __( 'Undo', 'formwerk' ),
								onClick: undoRemove,
							},
						] }
					>
						{ removed.step
							? sprintf(
									/* translators: %s: step title, or "Step 2". */
									__(
										'“%s” removed. Its fields moved to the neighbouring step.',
										'formwerk'
									),
									stepName( removed.step, removed.index )
							  )
							: sprintf(
									/* translators: %s: field label. */
									__( 'Field “%s” removed.', 'formwerk' ),
									removed.field.label ||
										__( '(no label)', 'formwerk' )
							  ) +
							  ( removed.users
									? ' ' +
									  sprintf(
											/* translators: %d: number of fields or steps. */
											_n(
												'%d condition used it and needs a new field now.',
												'%d conditions used it and need a new field now.',
												removed.users,
												'formwerk'
											),
											removed.users
									  )
									: '' ) +
							  ( removed.routeUsers
									? ' ' +
									  sprintf(
											/* translators: %d: number of routings. */
											_n(
												'%d routing under “Notification” used it and needs a new field now.',
												'%d routings under “Notification” used it and need a new field now.',
												removed.routeUsers,
												'formwerk'
											),
											removed.routeUsers
									  )
									: '' ) }
					</Snackbar>
				</div>
			) }
		</form>
	);
}
