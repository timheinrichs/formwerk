<?php
/**
 * @package Formwerk
 */

declare( strict_types=1 );

namespace Formwerk\Tests\Unit\Forms;

use Formwerk\Forms\Schema;
use Formwerk\Forms\Validator;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ValidatorTest extends TestCase {

	/**
	 * @return array<int, array<string, mixed>>
	 */
	private function fields(): array {
		return Schema::normalize(
			array(
				array(
					'type'  => 'heading',
					'label' => 'Anmeldung',
				),
				array(
					'type'     => 'text',
					'label'    => 'Name',
					'required' => true,
				),
				array(
					'type'     => 'email',
					'label'    => 'E-Mail',
					'required' => true,
				),
				array(
					'type'  => 'tel',
					'label' => 'Telefon',
				),
				array(
					'type'  => 'number',
					'label' => 'Personen',
				),
				array(
					'type'  => 'date',
					'label' => 'Termin',
				),
				array(
					'type'  => 'textarea',
					'label' => 'Nachricht',
				),
				array(
					'type'    => 'select',
					'label'   => 'Kurs',
					'options' => array( 'Grundkurs', 'Aufbaukurs' ),
				),
				array(
					'type'    => 'checkboxes',
					'label'   => 'Tage',
					'options' => array( 'Mo', 'Di', 'Mi' ),
				),
				array(
					'type'     => 'consent',
					'label'    => 'Datenschutz gelesen',
					'required' => true,
				),
			)
		)['fields'];
	}

	public function test_a_complete_submission_is_cleaned_and_accepted(): void {
		$result = Validator::validate(
			$this->fields(),
			array(
				'name'                => "  Anna\tBeispiel ",
				'e_mail'              => 'anna@example.com',
				'telefon'             => '+49 (0) 221 / 123-45',
				'personen'            => '2,5',
				'termin'              => '2027-02-28',
				'nachricht'           => "Zeile 1\r\nZeile 2",
				'kurs'                => 'Aufbaukurs',
				'tage'                => array( 'Mo', 'Mi', 'Mo' ),
				'datenschutz_gelesen' => '1',
				'not_a_field'         => 'ignored',
			)
		);

		$this->assertSame( array(), $result['errors'] );
		$this->assertSame(
			array(
				'name'                => 'Anna Beispiel',
				'e_mail'              => 'anna@example.com',
				'telefon'             => '+49 (0) 221 / 123-45',
				'personen'            => '2.5',
				'termin'              => '2027-02-28',
				'nachricht'           => "Zeile 1\nZeile 2",
				'kurs'                => 'Aufbaukurs',
				'tage'                => array( 'Mo', 'Mi' ),
				'datenschutz_gelesen' => true,
			),
			$result['values']
		);
	}

	public function test_an_empty_submission_lists_every_field_and_the_required_ones_as_errors(): void {
		$result = Validator::validate( $this->fields(), array() );

		$this->assertSame(
			array(
				'name'                => 'required',
				'e_mail'              => 'required',
				'datenschutz_gelesen' => 'required',
			),
			$result['errors']
		);
		$this->assertCount( 9, $result['values'] );
		$this->assertSame( array(), $result['values']['tage'] );
		$this->assertFalse( $result['values']['datenschutz_gelesen'] );
	}

	/**
	 * @return array<string, array{0: string, 1: mixed, 2: string}>
	 */
	public static function invalid_values(): array {
		return array(
			'email without domain'   => array( 'e_mail', 'anna@', 'email_invalid' ),
			'email with line break'  => array( 'e_mail', "anna@example.com\nBcc: x@example.com", 'email_invalid' ),
			'phone with letters'     => array( 'telefon', 'call me', 'tel_invalid' ),
			'phone too short'        => array( 'telefon', '12', 'tel_invalid' ),
			'number with text'       => array( 'personen', '2 Personen', 'number_invalid' ),
			'impossible date'        => array( 'termin', '2027-02-30', 'date_invalid' ),
			'date in another format' => array( 'termin', '28.02.2027', 'date_invalid' ),
			'option not offered'     => array( 'kurs', 'Geheimkurs', 'option_invalid' ),
			'checkbox not offered'   => array( 'tage', array( 'Mo', 'So' ), 'option_invalid' ),
			'text too long'          => array( 'name', 'x', 'placeholder' ),
			'message too long'       => array( 'nachricht', 'x', 'placeholder' ),
			'array for a text field' => array( 'name', array( 'a' ), 'required' ),
		);
	}

	#[DataProvider( 'invalid_values' )]
	public function test_invalid_values_are_named( string $name, $value, string $code ): void {
		if ( 'placeholder' === $code ) {
			$value = str_repeat( 'ä', ( 'name' === $name ? Validator::MAX_TEXT : Validator::MAX_TEXTAREA ) + 1 );
			$code  = 'too_long';
		}
		$result = Validator::validate( $this->fields(), array( $name => $value ) );

		$this->assertSame( $code, $result['errors'][ $name ] ?? null );
	}

	public function test_optional_fields_may_stay_empty(): void {
		$result = Validator::validate(
			$this->fields(),
			array(
				'telefon' => '  ',
				'termin'  => '',
				'kurs'    => '',
			)
		);

		$this->assertArrayNotHasKey( 'telefon', $result['errors'] );
		$this->assertArrayNotHasKey( 'termin', $result['errors'] );
		$this->assertArrayNotHasKey( 'kurs', $result['errors'] );
		$this->assertSame( '', $result['values']['telefon'] );
	}

	/**
	 * @return array<int, array<string, mixed>>
	 */
	private function new_fields(): array {
		return Schema::normalize(
			array(
				array(
					'type'  => 'url',
					'label' => 'Website',
				),
				array(
					'type'  => 'time',
					'label' => 'Uhrzeit',
				),
				array(
					'type'     => 'hidden',
					'label'    => 'Quelle',
					'required' => true,
				),
			)
		)['fields'];
	}

	/**
	 * @return array<string, array{0: string, 1: string, 2: string, 3: string}>
	 */
	public static function new_values(): array {
		return array(
			'full url'           => array( 'website', 'https://example.com/kurs?a=1', 'https://example.com/kurs?a=1', '' ),
			'url without scheme' => array( 'website', 'www.example.com', 'https://www.example.com', '' ),
			'url with http'      => array( 'website', 'http://example.com', 'http://example.com', '' ),
			'javascript url'     => array( 'website', 'javascript:alert(1)', 'javascript:alert(1)', 'url_invalid' ),
			'ftp url'            => array( 'website', 'ftp://example.com', 'ftp://example.com', 'url_invalid' ),
			'url with umlauts'   => array( 'website', 'www.müller-bau.de/über', 'https://www.müller-bau.de/über', '' ),
			'url with port'      => array( 'website', 'localhost:3000/x', 'https://localhost:3000/x', '' ),
			'host with port'     => array( 'website', 'shop.example.de:8443/login', 'https://shop.example.de:8443/login', '' ),
			'mailto url'         => array( 'website', 'mailto:anna@example.com', 'mailto:anna@example.com', 'url_invalid' ),
			'url with space'     => array( 'website', 'example com', 'example com', 'url_invalid' ),
			'time'               => array( 'uhrzeit', '09:30', '09:30', '' ),
			'time with seconds'  => array( 'uhrzeit', '09:30:15', '09:30', '' ),
			'time past midnight' => array( 'uhrzeit', '24:00', '24:00', 'time_invalid' ),
			'time in words'      => array( 'uhrzeit', 'halb zehn', 'halb zehn', 'time_invalid' ),
			'hidden value'       => array( 'quelle', " news\nletter ", 'news letter', '' ),
		);
	}

	#[DataProvider( 'new_values' )]
	public function test_url_time_and_hidden_values( string $name, string $raw, string $value, string $error ): void {
		$result = Validator::validate( $this->new_fields(), array( $name => $raw ) );

		$this->assertSame( $value, $result['values'][ $name ] );
		$this->assertSame( $error, $result['errors'][ $name ] ?? '' );
	}

	public function test_a_hidden_field_is_never_required(): void {
		$this->assertSame( array(), Validator::validate( $this->new_fields(), array() )['errors'] );
	}

	public function test_one_value_is_cleaned_like_in_a_submission(): void {
		$fields = $this->new_fields();

		$this->assertSame( array( 'https://www.example.com', '' ), Validator::clean( $fields[0], 'www.example.com' ) );
		$this->assertSame( array( '25:00', 'time_invalid' ), Validator::clean( $fields[1], '25:00' ) );
	}

	public function test_a_completed_url_still_fits_the_limit(): void {
		$raw    = 'example.com/' . str_repeat( 'a', Validator::MAX_TEXT - 12 );
		$result = Validator::validate( $this->new_fields(), array( 'website' => $raw ) );

		$this->assertSame( 'too_long', $result['errors']['website'] ?? null );
		$this->assertSame( Validator::MAX_TEXT, mb_strlen( $result['values']['website'] ) );
	}
}
