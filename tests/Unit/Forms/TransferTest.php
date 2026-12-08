<?php
/**
 * @package Formwerk
 */

declare( strict_types=1 );

namespace Formwerk\Tests\Unit\Forms;

use Formwerk\Forms\Transfer;
use Formwerk\Plugin;
use PHPUnit\Framework\TestCase;

final class TransferTest extends TestCase {

	private function form(): array {
		return array(
			'id'       => 12,
			'title'    => 'Registration',
			'modified' => '2026-12-01 10:00:00',
			'fields'   => array(
				array(
					'id'    => 'f1',
					'type'  => 'email',
					'name'  => 'email',
					'label' => 'Email',
				),
			),
			'steps'    => array(
				array(
					'id'    => 's1',
					'title' => 'You',
				),
			),
			'mail'     => array(
				'to'      => 'office@example.com',
				'subject' => 'New registration',
				'body'    => '{all_fields}',
				'routes'  => array(
					array(
						'to'         => 'events@example.com',
						'conditions' => array(
							'mode'  => 'all',
							'rules' => array(
								array(
									'field' => 'f1',
									'op'    => 'contains',
									'value' => 'example.org',
								),
							),
						),
					),
				),
			),
			'confirm'  => array( 'enabled' => false ),
			'messages' => array(
				'submit'  => 'Register now',
				'success' => 'Thank you. Your message has been sent.',
				'next'    => 'Next',
				'back'    => 'Back',
			),
			'settings' => array( 'type' => 'steps' ),
			'spam'     => 7,
		);
	}

	public function test_export_wraps_the_form_without_site_specific_data(): void {
		$export = Transfer::export( $this->form() );

		$this->assertSame( Transfer::FORMAT, $export['formwerk'] );
		$this->assertSame( Plugin::VERSION, $export['version'] );
		$this->assertSame( array( 'title', 'fields', 'steps', 'mail', 'confirm', 'messages', 'settings' ), array_keys( $export['form'] ) );
		$this->assertSame( 'Registration', $export['form']['title'] );
		$this->assertSame( $this->form()['fields'], $export['form']['fields'] );
		// Recipient rules travel with the mail settings.
		$this->assertSame( $this->form()['mail']['routes'], $export['form']['mail']['routes'] );
	}

	public function test_export_leaves_default_texts_empty_so_they_follow_the_language(): void {
		$messages = Transfer::export( $this->form() )['form']['messages'];

		$this->assertSame(
			array(
				'submit'  => 'Register now',
				'success' => '',
				'next'    => '',
				'back'    => '',
			),
			$messages
		);
	}

	public function test_unwrap_returns_the_exported_form(): void {
		$export = Transfer::export( $this->form() );
		$result = Transfer::unwrap( json_decode( (string) json_encode( $export ), true ) );

		$this->assertSame( '', $result['error'] );
		$this->assertSame( $export['form'], $result['form'] );
	}

	public function test_unwrap_rejects_other_files(): void {
		$this->assertSame( 'not_formwerk', Transfer::unwrap( null )['error'] );
		$this->assertSame( 'not_formwerk', Transfer::unwrap( 'text' )['error'] );
		$this->assertSame( 'not_formwerk', Transfer::unwrap( array( 'title' => 'x' ) )['error'] );
		$this->assertSame( 'not_formwerk', Transfer::unwrap( array( 'formwerk' => '1' ) )['error'] );
	}

	public function test_unwrap_rejects_a_newer_format(): void {
		$result = Transfer::unwrap(
			array(
				'formwerk' => Transfer::FORMAT + 1,
				'form'     => array(),
			)
		);

		$this->assertSame( 'format_newer', $result['error'] );
		$this->assertNull( $result['form'] );
	}

	public function test_unwrap_rejects_a_missing_form(): void {
		$this->assertSame( 'form_missing', Transfer::unwrap( array( 'formwerk' => Transfer::FORMAT ) )['error'] );
		$this->assertSame(
			'form_missing',
			Transfer::unwrap(
				array(
					'formwerk' => Transfer::FORMAT,
					'form'     => 'x',
				)
			)['error']
		);
	}

	public function test_unwrap_drops_ids_from_a_hand_edited_file(): void {
		$result = Transfer::unwrap(
			array(
				'formwerk' => Transfer::FORMAT,
				'form'     => array(
					'id'    => 99,
					'spam'  => 3,
					'title' => 'X',
				),
			)
		);

		$this->assertSame( array( 'title' => 'X' ), $result['form'] );
	}

	public function test_copy_title_is_shortened_to_fit(): void {
		$this->assertSame( 'Registration (copy)', Transfer::copy_title( 'Registration' ) );
		$this->assertSame( 200, mb_strlen( Transfer::copy_title( str_repeat( 'ä', 300 ) ) ) );
		$this->assertSame( 200, mb_strlen( Transfer::copy_title( str_repeat( 'ä', 300 ), array( str_repeat( 'ä', 191 ) . ' (copy)' ) ) ) );
	}

	public function test_copy_title_numbers_further_copies(): void {
		$taken = array( 'Registration', 'Registration (copy)', 'Registration (copy 2)' );

		$this->assertSame( 'Registration (copy 3)', Transfer::copy_title( 'Registration', $taken ) );
	}

	public function test_copy_of_a_copy_starts_from_the_original_name(): void {
		$taken = array( 'Registration', 'Registration (copy)' );

		$this->assertSame( 'Registration (copy 2)', Transfer::copy_title( 'Registration (copy)', $taken ) );
		$this->assertSame( 'Registration (copy 2)', Transfer::copy_title( 'Registration (copy 5)', $taken ) );
	}
}
